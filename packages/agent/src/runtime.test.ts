import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ResearchGraph } from './graph.js';

describe('runtime (getDefaultGraph)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.doUnmock('@langchain/google-vertexai');
    vi.doUnmock('./db/client.js');
    vi.doUnmock('./embeddings/vertex.js');
    vi.doUnmock('./search/index.js');
    vi.doUnmock('./graph.js');
  });

  it('não constrói o grafo na importação e memoiza a instância por processo', async () => {
    vi.stubEnv('DEMO', 'false');
    vi.stubEnv('MODEL_GRADE', 'gemini-3.5-flash-lite');
    vi.stubEnv('MODEL_ANSWER', 'gemini-3.6-flash');
    const fakeGraph = { invoke: vi.fn(), stream: vi.fn() } as unknown as ResearchGraph;
    const ChatVertexAI = vi.fn(function () {
      return {
        invoke: vi.fn(),
        withStructuredOutput: vi.fn(() => ({ invoke: vi.fn() })),
      };
    });
    const createDb = vi.fn(() => ({ db: {} as never, pool: {} as never }));
    const criarEmbeddings = vi.fn(() => ({ embedDocuments: vi.fn() }));
    const criarSearchProvider = vi.fn(() => ({ search: vi.fn() }));
    const buildGraph = vi.fn(() => fakeGraph);

    vi.doMock('@langchain/google-vertexai', () => ({ ChatVertexAI }));
    vi.doMock('./db/client.js', () => ({ createDb }));
    vi.doMock('./embeddings/vertex.js', () => ({ criarEmbeddings }));
    vi.doMock('./search/index.js', () => ({ criarSearchProvider }));
    vi.doMock('./graph.js', () => ({ buildGraph }));

    const runtime = await import('./runtime.js');

    // Importar o módulo nunca deve disparar conexões ou clients.
    expect(ChatVertexAI).not.toHaveBeenCalled();
    expect(createDb).not.toHaveBeenCalled();
    expect(criarEmbeddings).not.toHaveBeenCalled();
    expect(criarSearchProvider).not.toHaveBeenCalled();
    expect(buildGraph).not.toHaveBeenCalled();

    const first = runtime.getDefaultGraph();
    const second = runtime.getDefaultGraph();

    expect(first).toBe(fakeGraph);
    expect(second).toBe(first);
    expect(ChatVertexAI).toHaveBeenCalledTimes(2); // grade + answer
    expect(createDb).toHaveBeenCalledTimes(1);
    expect(criarEmbeddings).toHaveBeenCalledTimes(1);
    expect(criarSearchProvider).toHaveBeenCalledTimes(1);
    expect(buildGraph).toHaveBeenCalledTimes(1);

    runtime.resetDefaultGraph();
    runtime.getDefaultGraph();
    expect(buildGraph).toHaveBeenCalledTimes(2);
  });

  it('em DEMO=true não conecta no Postgres nem instancia ChatVertexAI', async () => {
    vi.stubEnv('DEMO', 'true');
    vi.stubEnv('MODEL_GRADE', '');
    vi.stubEnv('MODEL_ANSWER', '');
    vi.stubEnv('MODEL_EMBEDDING', '');
    const fakeGraph = { invoke: vi.fn(), stream: vi.fn() } as unknown as ResearchGraph;
    const ChatVertexAI = vi.fn();
    const createDb = vi.fn();
    const criarEmbeddings = vi.fn(() => ({ embedDocuments: vi.fn() }));
    const criarSearchProvider = vi.fn(() => ({ search: vi.fn() }));
    const buildGraph = vi.fn(() => fakeGraph);

    vi.doMock('@langchain/google-vertexai', () => ({ ChatVertexAI }));
    vi.doMock('./db/client.js', () => ({ createDb }));
    vi.doMock('./embeddings/vertex.js', () => ({ criarEmbeddings }));
    vi.doMock('./search/index.js', () => ({ criarSearchProvider }));
    vi.doMock('./graph.js', () => ({ buildGraph }));

    const runtime = await import('./runtime.js');
    const graph = runtime.createDefaultGraph();

    expect(graph).toBe(fakeGraph);
    expect(createDb).not.toHaveBeenCalled();
    expect(ChatVertexAI).not.toHaveBeenCalled();
    expect(criarEmbeddings).toHaveBeenCalledTimes(1);
    expect(criarSearchProvider).toHaveBeenCalledTimes(1);
    expect(buildGraph).toHaveBeenCalledTimes(1);
  });

  it('mantém grade e answer em GOOGLE_CLOUD_LOCATION mesmo quando GOOGLE_CLOUD_EMBEDDING_LOCATION difere', async () => {
    vi.stubEnv('MODEL_GRADE', 'gemini-3.5-flash-lite');
    vi.stubEnv('MODEL_ANSWER', 'gemini-3.7-flash');
    vi.stubEnv('GOOGLE_CLOUD_LOCATION', 'global');
    vi.stubEnv('GOOGLE_CLOUD_EMBEDDING_LOCATION', 'us-central1');

    const ChatVertexAI = vi.fn(function () {
      return {
        invoke: vi.fn(),
        withStructuredOutput: vi.fn(() => ({ invoke: vi.fn() })),
      };
    });

    vi.doMock('@langchain/google-vertexai', () => ({ ChatVertexAI }));

    const runtime = await import('./runtime.js');
    runtime.createGradeLlm();
    runtime.createAnswerLlm();

    expect(ChatVertexAI).toHaveBeenCalledWith({
      model: 'gemini-3.5-flash-lite',
      location: 'global',
      temperature: 0,
    });
    expect(ChatVertexAI).toHaveBeenCalledWith({
      model: 'gemini-3.7-flash',
      location: 'global',
      temperature: 0,
    });
  });
});
