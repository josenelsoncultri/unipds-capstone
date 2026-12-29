import { CallbackHandler } from '@langfuse/langchain';
import { LangfuseSpanProcessor } from '@langfuse/otel';
import { NodeTracerProvider } from '@opentelemetry/sdk-trace-node';

export interface LangfuseTelemetry {
  enabled: boolean;
  flush(): Promise<void>;
  shutdown(): Promise<void>;
}

export interface InitLangfuseOptions {
  env?: NodeJS.ProcessEnv;
  environment?: string;
  release?: string;
  exportMode?: 'immediate' | 'batched';
}

export interface LangfuseCallbackOptions {
  userId?: string;
  sessionId?: string;
  tags?: string[];
  version?: string;
  traceMetadata?: Record<string, unknown>;
  env?: NodeJS.ProcessEnv;
}

const NOOP_TELEMETRY: LangfuseTelemetry = {
  enabled: false,
  flush: async () => undefined,
  shutdown: async () => undefined,
};

let activeTelemetry: LangfuseTelemetry | undefined;

/**
 * Indica se as chaves mínimas do Langfuse estão configuradas no ambiente.
 * Sem ambas (`LANGFUSE_PUBLIC_KEY` e `LANGFUSE_SECRET_KEY`), nenhum provider
 * OpenTelemetry nem CallbackHandler deve ser criado ou registrado.
 */
export function isLangfuseConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.LANGFUSE_PUBLIC_KEY?.trim() && env.LANGFUSE_SECRET_KEY?.trim());
}

/**
 * Registra um `NodeTracerProvider` do OpenTelemetry com `LangfuseSpanProcessor`
 * uma única vez no processo quando as chaves do Langfuse estão configuradas.
 *
 * Sem as chaves configuradas, retorna um handle no-op sem registrar nada nem
 * impedir o processo de subir.
 */
export function initLangfuse(options: InitLangfuseOptions = {}): LangfuseTelemetry {
  if (activeTelemetry) {
    return activeTelemetry;
  }

  const env = options.env ?? process.env;
  if (!isLangfuseConfigured(env)) {
    return NOOP_TELEMETRY;
  }

  const publicKey = env.LANGFUSE_PUBLIC_KEY!.trim();
  const secretKey = env.LANGFUSE_SECRET_KEY!.trim();
  const baseUrl = env.LANGFUSE_BASE_URL?.trim() || undefined;

  const processor = new LangfuseSpanProcessor({
    publicKey,
    secretKey,
    ...(baseUrl ? { baseUrl } : {}),
    ...(options.environment ? { environment: options.environment } : {}),
    ...(options.release ? { release: options.release } : {}),
    ...(options.exportMode ? { exportMode: options.exportMode } : {}),
  });

  const provider = new NodeTracerProvider({
    spanProcessors: [processor],
  });
  provider.register();

  activeTelemetry = {
    enabled: true,
    flush: () => processor.forceFlush(),
    shutdown: () => provider.shutdown(),
  };

  return activeTelemetry;
}

/**
 * Cria um novo `CallbackHandler` (`@langfuse/langchain`) para uma execução do grafo.
 * Retorna `undefined` quando as chaves do Langfuse não estão configuradas.
 */
export function createLangfuseCallbackHandler(
  options: LangfuseCallbackOptions = {},
): CallbackHandler | undefined {
  const env = options.env ?? process.env;
  if (!isLangfuseConfigured(env)) {
    return undefined;
  }

  return new CallbackHandler({
    userId: options.userId,
    sessionId: options.sessionId,
    tags: options.tags,
    version: options.version,
    traceMetadata: options.traceMetadata,
  });
}

/**
 * Retorna um array de callbacks do Langfuse pronto para ser espalhado junto a outros callbacks
 * (ex.: `callbacks: [...criarLangfuseCallbacks({ tags }), criarMetricsCallback()]`).
 * Retorna `[]` quando as chaves do Langfuse não estão configuradas.
 */
export function criarLangfuseCallbacks(options: LangfuseCallbackOptions = {}): CallbackHandler[] {
  const handler = createLangfuseCallbackHandler(options);
  return handler ? [handler] : [];
}

/**
 * Encerra o provider ativo e limpa o estado memoizado (útil em testes).
 */
export async function resetLangfuseState(): Promise<void> {
  const telemetry = activeTelemetry;
  activeTelemetry = undefined;
  if (telemetry) {
    await telemetry.shutdown();
  }
}

export type { CallbackHandler as LangfuseCallbackHandler };
