import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RetrievedDoc } from './db/retrieve-similar.js';
import type { NewDocumentoWeb } from './db/schema.js';
import type { EmbeddingsClient } from './embeddings/vertex.js';
import { buildGraph, MAX_ITERATIONS } from './graph.js';
import type { AnswerLlm } from './nodes/answer.js';
import type { GradeLlm, GradeResult } from './nodes/grade.js';
import type { RetrieveSimilarFn } from './nodes/retrieve.js';
import type { SearchProvider } from './search/types.js';

const sampleDoc: RetrievedDoc = {
  source: 'cvm',
  id: 1,
  ticker: 'PETR4',
  companyName: 'Petrobras',
  setor: 'Petróleo e Gás',
  period: '2024Q4',
  periodEnd: '2024-12-31',
  receitaLiquida: 120000,
  lucroBruto: 60000,
  lucroLiquido: 25000,
  ativoTotal: 900000,
  patrimonioLiquido: 400000,
  caixaOperacional: 45000,
  sourceUrl: 'https://example.com/petr4',
  fetchedAt: new Date('2025-01-01T00:00:00Z'),
  paragraph: 'PETR4 2024Q4: lucro líquido 25000.',
  distance: 0.1,
};

function createFakeGradeLlm(responses: GradeResult[]) {
  let callIndex = 0;
  const invoke = vi.fn(async () => {
    const response = responses[Math.min(callIndex, responses.length - 1)]!;
    callIndex += 1;
    return response;
  });

  return {
    llm: {
      withStructuredOutput: vi.fn(() => ({ invoke })),
    } satisfies GradeLlm,
    invoke,
  };
}

function createBaseDeps(gradeLlm: GradeLlm) {
  const embeddings: EmbeddingsClient = {
    embedDocuments: vi.fn(async (texts: string[]) => texts.map(() => [0.1, 0.2, 0.3])),
  };
  const retrieveSimilar: RetrieveSimilarFn = vi.fn(async () => [sampleDoc]);
  const searchProvider: SearchProvider = {
    search: vi.fn(async () => [
      { title: 'Notícia PETR4', snippet: 'Resumo', url: 'https://news.example.com/petr4' },
    ]),
  };
  const insertedDocs: NewDocumentoWeb[] = [];
  const insertWebDocs = vi.fn(async (docs: NewDocumentoWeb[]) => {
    insertedDocs.push(...docs);
  });
  const answerLlm: AnswerLlm = {
    invoke: vi.fn(async () => 'No 4T24, a PETR4 reportou lucro líquido de 25000.'),
  };

  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      text: async () => '<p>Explicação da queda do lucro no 4T24.</p>',
    })),
  );

  return {
    embeddings,
    retrieveSimilar,
    gradeLlm,
    searchProvider,
    insertWebDocs,
    answerLlm,
    insertedDocs,
  };
}

async function collectVisitedNodes(
  app: ReturnType<typeof buildGraph>,
  question: string,
): Promise<{ nodes: string[]; iterations: number; answerText: string }> {
  const nodes: string[] = [];
  let iterations = 0;
  let answerText = '';

  for await (const chunk of await app.stream({ question })) {
    for (const [nodeName, update] of Object.entries(chunk)) {
      nodes.push(nodeName);
      if (
        update &&
        typeof update === 'object' &&
        'iterations' in update &&
        typeof update.iterations === 'number'
      ) {
        iterations += update.iterations;
      }
      if (
        update &&
        typeof update === 'object' &&
        'answerText' in update &&
        typeof update.answerText === 'string'
      ) {
        answerText = update.answerText;
      }
    }
  }

  return { nodes, iterations, answerText };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('buildGraph', () => {
  it('segue o caminho direto retrieve -> grade -> answer quando suficiente na primeira rodada', async () => {
    const { llm, invoke } = createFakeGradeLlm([{ sufficient: true, missingAspects: [] }]);
    const deps = createBaseDeps(llm);
    const app = buildGraph(deps);

    const { nodes, iterations, answerText } = await collectVisitedNodes(
      app,
      'Qual foi o lucro líquido da PETR4 no 4T24?',
    );

    expect(nodes).toEqual(['retrieve', 'grade', 'answer']);
    expect(iterations).toBe(1);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(deps.answerLlm.invoke).toHaveBeenCalledTimes(1);
    expect(answerText).toContain('No 4T24, a PETR4 reportou lucro líquido de 25000.');
    expect(answerText).toContain('Fontes:');
    expect(deps.searchProvider.search).not.toHaveBeenCalled();
    expect(deps.insertWebDocs).not.toHaveBeenCalled();
  });

  it('executa o loop completo retrieve -> grade -> webSearch -> retrieve -> grade -> answer quando insuficiente e depois suficiente', async () => {
    const { llm, invoke } = createFakeGradeLlm([
      { sufficient: false, missingAspects: ['motivo da queda do lucro'] },
      { sufficient: true, missingAspects: [] },
    ]);
    const deps = createBaseDeps(llm);
    const app = buildGraph(deps);

    const { nodes, iterations, answerText } = await collectVisitedNodes(
      app,
      'Por que o lucro da PETR4 caiu no 4T24?',
    );

    expect(nodes).toEqual(['retrieve', 'grade', 'webSearch', 'retrieve', 'grade', 'answer']);
    expect(iterations).toBe(2);
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(deps.answerLlm.invoke).toHaveBeenCalledTimes(1);
    expect(answerText).toContain('Fontes:');
    expect(deps.searchProvider.search).toHaveBeenCalledTimes(1);
    expect(deps.searchProvider.search).toHaveBeenCalledWith(
      'Por que o lucro da PETR4 caiu no 4T24? motivo da queda do lucro',
    );
    expect(deps.insertWebDocs).toHaveBeenCalledTimes(1);
    expect(deps.insertedDocs).toHaveLength(1);
  });

  it('corta exatamente em MAX_ITERATIONS rodadas de grade e vai para answer mesmo quando LLM sempre devolve insuficiente', async () => {
    const { llm, invoke } = createFakeGradeLlm([
      { sufficient: false, missingAspects: ['fato relevante recente'] },
    ]);
    const deps = createBaseDeps(llm);
    const app = buildGraph(deps);

    const { nodes, iterations, answerText } = await collectVisitedNodes(
      app,
      'Qual o guidance da PETR4 para 2026?',
    );

    expect(MAX_ITERATIONS).toBe(2);
    expect(nodes).toEqual(['retrieve', 'grade', 'webSearch', 'retrieve', 'grade', 'answer']);
    expect(nodes.filter((name) => name === 'grade')).toHaveLength(MAX_ITERATIONS);
    expect(iterations).toBe(MAX_ITERATIONS);
    expect(invoke).toHaveBeenCalledTimes(MAX_ITERATIONS);
    expect(deps.answerLlm.invoke).toHaveBeenCalledTimes(1);
    expect(answerText).toContain('Fontes:');
    expect(deps.searchProvider.search).toHaveBeenCalledTimes(MAX_ITERATIONS - 1);
  });

  it('degrada graciosamente e termina em answer quando searchProvider sempre falha', async () => {
    const { llm, invoke } = createFakeGradeLlm([
      { sufficient: false, missingAspects: ['fato relevante recente'] },
    ]);
    const deps = createBaseDeps(llm);
    deps.searchProvider = {
      search: vi.fn(async () => {
        throw new Error('Circuito aberto: provedor de busca indisponível');
      }),
    };
    const app = buildGraph(deps);

    const { nodes, iterations, answerText } = await collectVisitedNodes(
      app,
      'Qual o lucro e o guidance recente da PETR4?',
    );

    expect(nodes).toEqual(['retrieve', 'grade', 'webSearch', 'retrieve', 'grade', 'answer']);
    expect(iterations).toBe(MAX_ITERATIONS);
    expect(invoke).toHaveBeenCalledTimes(MAX_ITERATIONS);
    expect(deps.searchProvider.search).toHaveBeenCalledTimes(MAX_ITERATIONS - 1);
    expect(deps.insertWebDocs).not.toHaveBeenCalled();
    expect(deps.answerLlm.invoke).toHaveBeenCalledTimes(1);
    expect(answerText).toContain('No 4T24, a PETR4 reportou lucro líquido de 25000.');
    expect(answerText).toContain('Fontes:');
  });
});
