import { describe, expect, it, vi } from 'vitest';
import type { RetrievedDoc } from '../db/retrieve-similar.js';
import type { EmbeddingsClient } from '../embeddings/vertex.js';
import { makeRetrieveNode, type RetrieveSimilarFn } from './retrieve.js';

const sampleDoc: RetrievedDoc = {
  source: 'cvm',
  id: 1,
  ticker: 'VALE3',
  companyName: 'Vale',
  setor: 'Mineração',
  period: '2024Q4',
  periodEnd: '2024-12-31',
  receitaLiquida: 5000,
  lucroBruto: 2500,
  lucroLiquido: 1200,
  ativoTotal: 9000,
  patrimonioLiquido: 4500,
  caixaOperacional: 1500,
  sourceUrl: 'https://example.com/vale3',
  fetchedAt: new Date('2025-01-01T00:00:00Z'),
  paragraph: 'Resultado operacional da Vale no quarto trimestre.',
  distance: 0.08,
};

describe('makeRetrieveNode', () => {
  it('gera embedding da pergunta e busca documentos com topK default 5', async () => {
    const fakeVector = [0.5, 0.25, 0.125];
    const embeddings: EmbeddingsClient = {
      embedDocuments: vi.fn(async () => [fakeVector]),
    };
    const retrieveSimilar: RetrieveSimilarFn = vi.fn(async () => [sampleDoc]);

    const retrieve = makeRetrieveNode(embeddings, retrieveSimilar);
    const result = await retrieve({ question: '  Qual foi o lucro da Vale?  ' });

    expect(embeddings.embedDocuments).toHaveBeenCalledWith(['Qual foi o lucro da Vale?']);
    expect(retrieveSimilar).toHaveBeenCalledWith(fakeVector, 5);
    expect(result).toEqual({ documents: [sampleDoc] });
  });

  it('usa o topK customizado quando informado', async () => {
    const embeddings: EmbeddingsClient = {
      embedDocuments: vi.fn(async () => [[0.1, 0.2]]),
    };
    const retrieveSimilar: RetrieveSimilarFn = vi.fn(async () => []);

    const retrieve = makeRetrieveNode(embeddings, retrieveSimilar, 8);
    await retrieve({ question: 'Receita líquida da PETR4' });

    expect(retrieveSimilar).toHaveBeenCalledWith([0.1, 0.2], 8);
  });

  it('retorna documentos vazios sem chamar embeddings quando a pergunta é vazia', async () => {
    const embeddings: EmbeddingsClient = {
      embedDocuments: vi.fn(async () => []),
    };
    const retrieveSimilar: RetrieveSimilarFn = vi.fn(async () => [sampleDoc]);

    const retrieve = makeRetrieveNode(embeddings, retrieveSimilar);
    const result = await retrieve({ question: '   ' });

    expect(result).toEqual({ documents: [] });
    expect(embeddings.embedDocuments).not.toHaveBeenCalled();
    expect(retrieveSimilar).not.toHaveBeenCalled();
  });

  it('lança erro quando o cliente de embeddings não retorna vetor', async () => {
    const embeddings: EmbeddingsClient = {
      embedDocuments: vi.fn(async () => []),
    };
    const retrieveSimilar: RetrieveSimilarFn = vi.fn(async () => []);

    const retrieve = makeRetrieveNode(embeddings, retrieveSimilar);

    await expect(retrieve({ question: 'Pergunta válida' })).rejects.toThrow(
      'Não foi possível gerar embedding para a pergunta.',
    );
    expect(retrieveSimilar).not.toHaveBeenCalled();
  });
});
