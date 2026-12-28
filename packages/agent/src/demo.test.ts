import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEMO_ANSWER_TEXT,
  DEMO_VALE_DOC,
  criarAnswerLlmDemo,
  criarBuscarDemo,
  criarGradeLlmDemo,
  isDemoMode,
} from './demo.js';
import {
  DEFAULT_EMBEDDING_DIMENSIONS,
  criarEmbeddings,
  criarEmbeddingsReal,
} from './embeddings/vertex.js';
import { gradeResultSchema } from './nodes/grade.js';
import { createDefaultGraph } from './runtime.js';
import { seedDocumentos } from './seed/run.js';

describe('modo DEMO=true no grafo inteiro', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('isDemoMode interpreta DEMO=true (case-insensitive e com espaços)', () => {
    vi.stubEnv('DEMO', 'true');
    expect(isDemoMode()).toBe(true);

    vi.stubEnv('DEMO', '  TRUE  ');
    expect(isDemoMode()).toBe(true);

    vi.stubEnv('DEMO', 'false');
    expect(isDemoMode()).toBe(false);

    vi.stubEnv('DEMO', '');
    expect(isDemoMode()).toBe(false);
  });

  it('criarEmbeddings devolve vetor de zeros em DEMO=true sem exigir MODEL_EMBEDDING ou fetch', async () => {
    vi.stubEnv('DEMO', 'true');
    vi.stubEnv('MODEL_EMBEDDING', '');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const embeddings = criarEmbeddings();
    const vectors = await embeddings.embedDocuments(['pergunta 1', 'pergunta 2']);

    expect(vectors).toHaveLength(2);
    expect(vectors[0]).toHaveLength(DEFAULT_EMBEDDING_DIMENSIONS);
    expect(vectors[0].every((v) => v === 0)).toBe(true);
    expect(vectors[1]).toHaveLength(DEFAULT_EMBEDDING_DIMENSIONS);
    expect(vectors[1].every((v) => v === 0)).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('criarEmbeddingsReal permanece isolado do modo DEMO e exige MODEL_EMBEDDING', () => {
    vi.stubEnv('DEMO', 'true');
    vi.stubEnv('MODEL_EMBEDDING', '');
    vi.stubEnv('EMBEDDING_MODEL', '');

    expect(() => criarEmbeddingsReal()).toThrow('MODEL_EMBEDDING não definida.');
  });

  it('seedDocumentos recusa rodar sem fake injetado quando DEMO=true', async () => {
    vi.stubEnv('DEMO', 'true');
    await expect(seedDocumentos()).rejects.toThrow('DEMO=true');
  });

  it('criarBuscarDemo sempre devolve o mesmo documento congelado da Vale', async () => {
    const buscar = criarBuscarDemo();
    const docs = await buscar(new Array<number>(768).fill(0), 5);

    expect(docs).toHaveLength(1);
    expect(docs[0]).toBe(DEMO_VALE_DOC);
    expect(docs[0].ticker).toBe('VALE');
    expect(docs[0].source).toBe('cvm');
    expect(Object.isFrozen(DEMO_VALE_DOC)).toBe(true);
    expect(await buscar([], 0)).toEqual([]);
  });

  it('criarGradeLlmDemo sempre considera o contexto suficiente', async () => {
    const llm = criarGradeLlmDemo();
    const result = await llm.withStructuredOutput(gradeResultSchema).invoke('qualquer prompt');
    expect(result).toEqual({ sufficient: true, missingAspects: [] });
  });

  it('criarAnswerLlmDemo sempre retorna a resposta fixa', async () => {
    const llm = criarAnswerLlmDemo();
    expect(await llm.invoke('qualquer prompt')).toBe(DEMO_ANSWER_TEXT);
  });

  it('executa createDefaultGraph() ponta a ponta em DEMO=true sem banco nem Vertex AI', async () => {
    vi.stubEnv('DEMO', 'true');
    vi.stubEnv('MODEL_GRADE', '');
    vi.stubEnv('MODEL_ANSWER', '');
    vi.stubEnv('MODEL_EMBEDDING', '');
    vi.stubEnv('DATABASE_URL', '');
    vi.stubEnv('SERPER_API_KEY', '');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const graph = createDefaultGraph();
    const result = await graph.invoke({ question: 'Qual foi o resultado da Vale?' });

    expect(result.sufficient).toBe(true);
    expect(result.documents).toEqual([DEMO_VALE_DOC]);
    expect(result.answerText).toContain('Vale S.A.');
    expect(result.answerText).toContain('R$ 56,7 bilhões');
    expect(result.answerText).toContain('2025-09-30');
    expect(result.answerText).toContain('Fontes:');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
