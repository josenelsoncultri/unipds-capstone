import { Counter, Registry } from 'prom-client';
import { dailyTokenBudget, type TokenBudgetRecorder } from './budget.js';

export interface ModelPricing {
  /** Preço em USD por 1 milhão de tokens de entrada. */
  input: number;
  /** Preço em USD por 1 milhão de tokens de saída. */
  output: number;
}

/**
 * Tabela de preços de referência em USD por 1 milhão de tokens.
 * Modelos ausentes desta tabela geram aviso no log e contabilizam custo zero,
 * nunca interrompendo a resposta do agente.
 */
export const MODEL_PRICING_USD_PER_MILLION: Readonly<Record<string, ModelPricing>> = {
  'gemini-3.5-flash-lite': { input: 0.1, output: 0.4 },
  'gemini-3.5-flash': { input: 0.3, output: 2.5 },
  'gemini-3.6-flash': { input: 0.3, output: 2.5 },
};

export interface LlmTokenUsageMetadata {
  input_tokens?: number;
  output_tokens?: number;
  total_tokens?: number;
}

export interface LlmGenerationLike {
  message?: {
    usage_metadata?: LlmTokenUsageMetadata;
  };
}

export interface LlmResultLike {
  generations?: unknown[][];
}

export interface MetricsCounters {
  registry: Registry;
  llmTokensTotal: Counter<'node' | 'model' | 'kind'>;
  llmCostUsdTotal: Counter<'node' | 'model'>;
}

/**
 * Cria um conjunto isolado de contadores Prometheus num Registry próprio.
 */
export function createMetricsCounters(registry = new Registry()): MetricsCounters {
  const llmTokensTotal = new Counter({
    name: 'llm_tokens_total',
    help: 'Total de tokens reais consumidos por chamadas LLM (usage_metadata da Vertex AI).',
    labelNames: ['node', 'model', 'kind'] as const,
    registers: [registry],
  });

  const llmCostUsdTotal = new Counter({
    name: 'llm_cost_usd_total',
    help: 'Custo acumulado em USD estimado a partir da tabela de preço e dos tokens reais.',
    labelNames: ['node', 'model'] as const,
    registers: [registry],
  });

  return { registry, llmTokensTotal, llmCostUsdTotal };
}

const defaultCounters = createMetricsCounters();

export const metricsRegistry: Registry = defaultCounters.registry;
export const llmTokensTotal: Counter<'node' | 'model' | 'kind'> = defaultCounters.llmTokensTotal;
export const llmCostUsdTotal: Counter<'node' | 'model'> = defaultCounters.llmCostUsdTotal;

export interface MetricsCallbackHandler {
  handleChatModelStart(
    llm: unknown,
    messages: unknown,
    runId: string,
    parentRunId?: string,
    extraParams?: Record<string, unknown>,
    tags?: string[],
    metadata?: Record<string, unknown>,
    runName?: string,
  ): void;
  handleLLMEnd(output: LlmResultLike, runId: string): void;
  handleLLMError(error: unknown, runId: string): void;
}

export interface MetricsCallbackOptions {
  tokensCounter?: Counter<'node' | 'model' | 'kind'>;
  costCounter?: Counter<'node' | 'model'>;
  budget?: TokenBudgetRecorder;
  pricing?: Readonly<Record<string, ModelPricing>>;
  warn?: (message: string) => void;
}

interface PendingRunInfo {
  node: string;
  model: string;
}

function readLabel(value: unknown): string {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : 'unknown';
}

function extractRealUsage(
  output: LlmResultLike,
): { inputTokens: number; outputTokens: number } | undefined {
  const generationGroups = output?.generations;
  if (!Array.isArray(generationGroups)) {
    return undefined;
  }

  let inputTokens = 0;
  let outputTokens = 0;
  let foundUsage = false;

  for (const group of generationGroups) {
    if (!Array.isArray(group)) {
      continue;
    }
    for (const generation of group) {
      const usage = (generation as LlmGenerationLike | undefined)?.message?.usage_metadata;
      if (!usage || typeof usage !== 'object') {
        continue;
      }

      const hasInput = typeof usage.input_tokens === 'number' && Number.isFinite(usage.input_tokens);
      const hasOutput =
        typeof usage.output_tokens === 'number' && Number.isFinite(usage.output_tokens);

      if (hasInput || hasOutput) {
        foundUsage = true;
        if (hasInput && usage.input_tokens! > 0) {
          inputTokens += usage.input_tokens!;
        }
        if (hasOutput && usage.output_tokens! > 0) {
          outputTokens += usage.output_tokens!;
        }
      }
    }
  }

  return foundUsage ? { inputTokens, outputTokens } : undefined;
}

/**
 * Cria um callback LangChain genérico (sem `name`, para o `CallbackManager` envolvê-lo via
 * `BaseCallbackHandler.fromMethods`) que correlaciona `handleChatModelStart` e `handleLLMEnd`
 * por `runId`, lendo `metadata.langgraph_node` e `metadata.ls_model_name`, e incrementa os
 * contadores Prometheus exclusivamente com `usage_metadata` real.
 *
 * Deve ser passado somado aos callbacks do Langfuse no call site de `graph.stream()`/`invoke()`,
 * nunca dentro dos nós nem de `runtime.ts`, pois um `callbacks` explícito dentro de um nó
 * substituiria o CallbackManager propagado via AsyncLocalStorage pelo LangGraph.
 */
export function criarMetricsCallback(options: MetricsCallbackOptions = {}): MetricsCallbackHandler {
  const tokensCounter = options.tokensCounter ?? llmTokensTotal;
  const costCounter = options.costCounter ?? llmCostUsdTotal;
  const budget = options.budget ?? dailyTokenBudget;
  const pricing = options.pricing ?? MODEL_PRICING_USD_PER_MILLION;
  const warn = options.warn ?? ((message: string) => console.warn(message));

  const pendingRuns = new Map<string, PendingRunInfo>();

  return {
    handleChatModelStart(
      _llm,
      _messages,
      runId,
      _parentRunId,
      _extraParams,
      _tags,
      metadata,
    ) {
      try {
        if (!runId) {
          return;
        }
        const node = readLabel(metadata?.langgraph_node);
        const model = readLabel(metadata?.ls_model_name);
        pendingRuns.set(runId, { node, model });
      } catch (error) {
        warn(`[metrics] Falha ao registrar início de execução LLM: ${String(error)}`);
      }
    },

    handleLLMEnd(output, runId) {
      try {
        const run = pendingRuns.get(runId);
        pendingRuns.delete(runId);
        if (!run) {
          return;
        }

        const usage = extractRealUsage(output);
        if (!usage) {
          return;
        }

        const { node, model } = run;
        if (usage.inputTokens > 0) {
          tokensCounter.inc({ node, model, kind: 'input' }, usage.inputTokens);
        }
        if (usage.outputTokens > 0) {
          tokensCounter.inc({ node, model, kind: 'output' }, usage.outputTokens);
        }

        const totalTokens = usage.inputTokens + usage.outputTokens;
        if (totalTokens > 0) {
          budget.record(totalTokens);
        }

        const modelPrice = Object.hasOwn(pricing, model) ? pricing[model] : undefined;
        if (!modelPrice) {
          warn(
            `[metrics] Modelo "${model}" não encontrado na tabela de preços USD/1M; contabilizando custo zero.`,
          );
          costCounter.inc({ node, model }, 0);
          return;
        }

        const costUsd =
          (usage.inputTokens / 1_000_000) * modelPrice.input +
          (usage.outputTokens / 1_000_000) * modelPrice.output;
        costCounter.inc({ node, model }, costUsd);
      } catch (error) {
        warn(`[metrics] Falha ao contabilizar métricas LLM: ${String(error)}`);
      }
    },

    handleLLMError(_error, runId) {
      pendingRuns.delete(runId);
    },
  };
}
