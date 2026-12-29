import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  registerMock,
  shutdownMock,
  forceFlushMock,
  NodeTracerProviderMock,
  LangfuseSpanProcessorMock,
  CallbackHandlerMock,
} = vi.hoisted(() => {
  const registerMock = vi.fn();
  const shutdownMock = vi.fn(async () => undefined);
  const forceFlushMock = vi.fn(async () => undefined);
  const NodeTracerProviderMock = vi.fn(function (this: Record<string, unknown>, options: unknown) {
    this.options = options;
    this.register = registerMock;
    this.shutdown = shutdownMock;
  });
  const LangfuseSpanProcessorMock = vi.fn(function (
    this: Record<string, unknown>,
    options: unknown,
  ) {
    this.options = options;
    this.forceFlush = forceFlushMock;
  });
  const CallbackHandlerMock = vi.fn(function (this: Record<string, unknown>, options: unknown) {
    this.name = 'LangfuseCallbackHandler';
    this.options = options;
  });
  return {
    registerMock,
    shutdownMock,
    forceFlushMock,
    NodeTracerProviderMock,
    LangfuseSpanProcessorMock,
    CallbackHandlerMock,
  };
});

vi.mock('@opentelemetry/sdk-trace-node', () => ({
  NodeTracerProvider: NodeTracerProviderMock,
}));

vi.mock('@langfuse/otel', () => ({
  LangfuseSpanProcessor: LangfuseSpanProcessorMock,
}));

vi.mock('@langfuse/langchain', () => ({
  CallbackHandler: CallbackHandlerMock,
}));

import {
  createLangfuseCallbackHandler,
  initLangfuse,
  isLangfuseConfigured,
  resetLangfuseState,
} from './observability.js';

describe('observability (Langfuse)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.LANGFUSE_PUBLIC_KEY;
    delete process.env.LANGFUSE_SECRET_KEY;
    delete process.env.LANGFUSE_BASE_URL;
  });

  afterEach(async () => {
    await resetLangfuseState();
  });

  it('retorna no-op e não registra provider sem as chaves configuradas', async () => {
    expect(isLangfuseConfigured()).toBe(false);
    expect(isLangfuseConfigured({ LANGFUSE_PUBLIC_KEY: 'pk-only' })).toBe(false);
    expect(isLangfuseConfigured({ LANGFUSE_SECRET_KEY: 'sk-only' })).toBe(false);
    expect(isLangfuseConfigured({ LANGFUSE_PUBLIC_KEY: '   ', LANGFUSE_SECRET_KEY: '   ' })).toBe(
      false,
    );

    const telemetry = initLangfuse();
    expect(telemetry.enabled).toBe(false);
    expect(NodeTracerProviderMock).not.toHaveBeenCalled();
    expect(LangfuseSpanProcessorMock).not.toHaveBeenCalled();
    expect(registerMock).not.toHaveBeenCalled();

    expect(createLangfuseCallbackHandler()).toBeUndefined();
    expect(CallbackHandlerMock).not.toHaveBeenCalled();

    await expect(telemetry.flush()).resolves.toBeUndefined();
    await expect(telemetry.shutdown()).resolves.toBeUndefined();
  });

  it('registra NodeTracerProvider com LangfuseSpanProcessor apenas uma vez quando configurado', async () => {
    process.env.LANGFUSE_PUBLIC_KEY = 'pk-lf-test';
    process.env.LANGFUSE_SECRET_KEY = 'sk-lf-test';
    process.env.LANGFUSE_BASE_URL = 'https://cloud.langfuse.com';

    expect(isLangfuseConfigured()).toBe(true);

    const first = initLangfuse();
    const second = initLangfuse();

    expect(first.enabled).toBe(true);
    expect(second).toBe(first);
    expect(LangfuseSpanProcessorMock).toHaveBeenCalledTimes(1);
    expect(LangfuseSpanProcessorMock).toHaveBeenCalledWith({
      publicKey: 'pk-lf-test',
      secretKey: 'sk-lf-test',
      baseUrl: 'https://cloud.langfuse.com',
    });
    expect(NodeTracerProviderMock).toHaveBeenCalledTimes(1);
    expect(registerMock).toHaveBeenCalledTimes(1);

    await first.flush();
    expect(forceFlushMock).toHaveBeenCalledTimes(1);

    await first.shutdown();
    expect(shutdownMock).toHaveBeenCalledTimes(1);
  });

  it('cria um novo CallbackHandler a cada chamada quando configurado', () => {
    process.env.LANGFUSE_PUBLIC_KEY = 'pk-lf-test';
    process.env.LANGFUSE_SECRET_KEY = 'sk-lf-test';

    const handlerA = createLangfuseCallbackHandler({ tags: ['api', 'chat'] });
    const handlerB = createLangfuseCallbackHandler({ tags: ['mcp', 'perguntar'] });

    expect(handlerA).toBeDefined();
    expect(handlerB).toBeDefined();
    expect(handlerA).not.toBe(handlerB);
    expect(CallbackHandlerMock).toHaveBeenCalledTimes(2);
    expect(CallbackHandlerMock).toHaveBeenNthCalledWith(1, {
      userId: undefined,
      sessionId: undefined,
      tags: ['api', 'chat'],
      version: undefined,
      traceMetadata: undefined,
    });
    expect(CallbackHandlerMock).toHaveBeenNthCalledWith(2, {
      userId: undefined,
      sessionId: undefined,
      tags: ['mcp', 'perguntar'],
      version: undefined,
      traceMetadata: undefined,
    });
  });
});
