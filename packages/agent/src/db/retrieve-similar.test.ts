import { describe, expect, it, vi } from 'vitest';
import type { AgentDb } from './client.js';
import { DEFAULT_TOP_K, retrieveSimilar, type RetrievedDoc } from './retrieve-similar.js';

function createFakeDb(rows: RetrievedDoc[]) {
  const limit = vi.fn(async () => rows);
  const orderBy = vi.fn(() => ({ limit }));
  const where = vi.fn(() => ({ orderBy }));
  const from = vi.fn(() => ({ where }));
  const select = vi.fn(() => ({ from }));

  return {
    db: { select } as unknown as AgentDb,
    spies: { select, from, where, orderBy, limit },
  };
}

const sampleDoc: RetrievedDoc = {
  id: 1,
  ticker: 'PETR4',
  companyName: 'Petrobras',
  setor: 'Petróleo e Gás',
  period: '2024Q4',
  periodEnd: '2024-12-31',
  receitaLiquida: 1000,
  lucroBruto: 500,
  lucroLiquido: 250,
  ativoTotal: 2000,
  patrimonioLiquido: 1000,
  caixaOperacional: 300,
  sourceUrl: 'https://example.com/petr4',
  fetchedAt: new Date('2025-01-01T00:00:00Z'),
  paragraph: 'Resultado financeiro da Petrobras.',
  distance: 0.12,
};

describe('retrieveSimilar', () => {
  it('busca top-k documentos ordenados por distância de cosseno com default 5', async () => {
    const { db, spies } = createFakeDb([sampleDoc]);
    const embedding = [0.1, 0.2, 0.3];

    const result = await retrieveSimilar(db, embedding);

    expect(result).toEqual([sampleDoc]);
    expect(spies.select).toHaveBeenCalledTimes(1);
    expect(spies.where).toHaveBeenCalledTimes(1);
    expect(spies.orderBy).toHaveBeenCalledTimes(1);
    expect(spies.limit).toHaveBeenCalledWith(DEFAULT_TOP_K);
  });

  it('respeita topK customizado', async () => {
    const { db, spies } = createFakeDb([]);

    await retrieveSimilar(db, [0.1, 0.2], 3);

    expect(spies.limit).toHaveBeenCalledWith(3);
  });

  it('retorna lista vazia sem consultar o banco quando topK <= 0 ou embedding vazio', async () => {
    const { db, spies } = createFakeDb([sampleDoc]);

    expect(await retrieveSimilar(db, [0.1], 0)).toEqual([]);
    expect(await retrieveSimilar(db, [], 5)).toEqual([]);
    expect(spies.select).not.toHaveBeenCalled();
  });
});
