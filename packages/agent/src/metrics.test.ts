import { Registry } from 'prom-client';
import { describe, expect, it, vi } from 'vitest';
import {
  createMetricsCounters,
  criarMetricsCallback,
  metricsRegistry,
  type LlmResultLike,
} from './metrics.js';

function llmResultWithUsage(inputTokens: number, outputTokens: number): LlmResultLike {
  return {
    generations: [
      [
        {
          message: {
            usage_metadata: {
              input_tokens: inputTokens,
              output_tokens: outputTokens,
              total_tokens: inputTokens + outputTokens,
            },
          },
        },
      ],
    ],
  };
}

describe('metrics (Prometheus + callback LangChain)', () => {
  it('usa um Registry próprio separado do registro global padrão', async () => {
    const names = (await metricsRegistry.getMetricsAsJSON()).map((metric) => metric.name);
    expect(names).toContain('llm_tokens_total');
    expect(names).toContain('llm_cost_usd_total');
  });

  it('correlaciona handleChatModelStart e handleLLMEnd por runId e incrementa tokens e custo reais', async () => {
    const { registry, llmTokensTotal, llmCostUsdTotal } = createMetricsCounters(new Registry());
    const warn = vi.fn();

    const callback = criarMetricsCallback({
      tokensCounter: llmTokensTotal,
      costCounter: llmCostUsdTotal,
      pricing: {
        'gemini-3.5-flash-lite': { input: 0.1, output: 0.4 },
        'gemini-3.6-flash': { input: 0.3, output: 2.5 },
      },
      warn,
    });

    // Duas execuções concorrentes fora de ordem no encerramento
    callback.handleChatModelStart({}, [], 'run-grade', undefined, undefined, undefined, {
      langgraph_node: 'grade',
      ls_model_name: 'gemini-3.5-flash-lite',
    });
    callback.handleChatModelStart({}, [], 'run-answer', undefined, undefined, undefined, {
      langgraph_node: 'answer',
      ls_model_name: 'gemini-3.6-flash',
    });

    callback.handleLLMEnd(llmResultWithUsage(2_000, 1_000), 'run-answer');
    callback.handleLLMEnd(llmResultWithUsage(500, 100), 'run-grade');

    expect(warn).not.toHaveBeenCalled();

    const tokenMetric = await registry.getSingleMetric('llm_tokens_total')?.get();
    expect(tokenMetric?.values).toEqual(
      expect.arrayContaining([
        {
          labels: { node: 'answer', model: 'gemini-3.6-flash', kind: 'input' },
          value: 2_000,
        },
        {
          labels: { node: 'answer', model: 'gemini-3.6-flash', kind: 'output' },
          value: 1_000,
        },
        {
          labels: { node: 'grade', model: 'gemini-3.5-flash-lite', kind: 'input' },
          value: 500,
        },
        {
          labels: { node: 'grade', model: 'gemini-3.5-flash-lite', kind: 'output' },
          value: 100,
        },
      ]),
    );

    const costMetric = await registry.getSingleMetric('llm_cost_usd_total')?.get();
    const answerCost = costMetric?.values.find((entry) => entry.labels.node === 'answer')?.value;
    const gradeCost = costMetric?.values.find((entry) => entry.labels.node === 'grade')?.value;

    // answer: (2000 / 1e6) * 0.3 + (1000 / 1e6) * 2.5 = 0.0006 + 0.0025 = 0.0031
    expect(answerCost).toBeCloseTo(0.0031, 10);
    // grade: (500 / 1e6) * 0.1 + (100 / 1e6) * 0.4 = 0.00005 + 0.00004 = 0.00009
    expect(gradeCost).toBeCloseTo(0.00009, 10);
  });

  it('não estima tokens quando usage_metadata está ausente', async () => {
    const { registry, llmTokensTotal, llmCostUsdTotal } = createMetricsCounters(new Registry());
    const warn = vi.fn();
    const callback = criarMetricsCallback({
      tokensCounter: llmTokensTotal,
      costCounter: llmCostUsdTotal,
      warn,
    });

    callback.handleChatModelStart({}, [], 'run-no-usage', undefined, undefined, undefined, {
      langgraph_node: 'answer',
      ls_model_name: 'gemini-3.6-flash',
    });
    callback.handleLLMEnd({ generations: [[{ message: {} }]] }, 'run-no-usage');

    const tokenMetric = await registry.getSingleMetric('llm_tokens_total')?.get();
    const costMetric = await registry.getSingleMetric('llm_cost_usd_total')?.get();

    expect(tokenMetric?.values).toEqual([]);
    expect(costMetric?.values).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('loga aviso e contabiliza custo zero para modelo fora da tabela sem lançar erro', async () => {
    const { registry, llmTokensTotal, llmCostUsdTotal } = createMetricsCounters(new Registry());
    const warn = vi.fn();
    const callback = criarMetricsCallback({
      tokensCounter: llmTokensTotal,
      costCounter: llmCostUsdTotal,
      pricing: {
        'gemini-3.5-flash-lite': { input: 0.1, output: 0.4 },
      },
      warn,
    });

    callback.handleChatModelStart({}, [], 'run-unknown-price', undefined, undefined, undefined, {
      langgraph_node: 'answer',
      ls_model_name: 'modelo-desconhecido-xyz',
    });

    expect(() => {
      callback.handleLLMEnd(llmResultWithUsage(1_000, 500), 'run-unknown-price');
    }).not.toThrow();

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('modelo-desconhecido-xyz'));

    const tokenMetric = await registry.getSingleMetric('llm_tokens_total')?.get();
    expect(tokenMetric?.values).toEqual(
      expect.arrayContaining([
        {
          labels: { node: 'answer', model: 'modelo-desconhecido-xyz', kind: 'input' },
          value: 1_000,
        },
        {
          labels: { node: 'answer', model: 'modelo-desconhecido-xyz', kind: 'output' },
          value: 500,
        },
      ]),
    );

    const costMetric = await registry.getSingleMetric('llm_cost_usd_total')?.get();
    expect(costMetric?.values).toEqual([
      {
        labels: { node: 'answer', model: 'modelo-desconhecido-xyz' },
        value: 0,
      },
    ]);
  });

  it('descarta o runId pendente em handleLLMError sem vazar estado', async () => {
    const { registry, llmTokensTotal, llmCostUsdTotal } = createMetricsCounters(new Registry());
    const callback = criarMetricsCallback({
      tokensCounter: llmTokensTotal,
      costCounter: llmCostUsdTotal,
    });

    callback.handleChatModelStart({}, [], 'run-err', undefined, undefined, undefined, {
      langgraph_node: 'grade',
      ls_model_name: 'gemini-3.5-flash-lite',
    });
    callback.handleLLMError(new Error('timeout'), 'run-err');
    callback.handleLLMEnd(llmResultWithUsage(500, 200), 'run-err');

    const tokenMetric = await registry.getSingleMetric('llm_tokens_total')?.get();
    expect(tokenMetric?.values).toEqual([]);
  });

  it('nunca expõe propriedade name para o CallbackManager envolvê-lo via BaseCallbackHandler.fromMethods', () => {
    const callback = criarMetricsCallback();
    expect('name' in callback).toBe(false);
  });
});
