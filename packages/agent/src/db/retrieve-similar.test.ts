import { describe, expect, it, vi } from 'vitest';
import type { AgentDb } from './client.js';
import {
  DEFAULT_TOP_K,
  retrieveSimilar,
  type RetrievedCvmDoc,
  type RetrievedWebDoc,
} from './retrieve-similar.js';
import { documentos, documentosWeb } from './schema.js';

function createFakeDb(
  cvmRows: Array<Omit<RetrievedCvmDoc, 'source'>>,
  webRows: Array<Omit<RetrievedWebDoc, 'source'>>,
) {
  const calls: Array<{ table: unknown; limit: number }> = [];

  const select = vi.fn(() => ({
    from: vi.fn((table: unknown) => ({
      where: vi.fn(() => ({
        orderBy: vi.fn(() => ({
          limit: vi.fn(async (limit: number) => {
            calls.push({ table, limit });
            if (table === documentos) {
              return cvmRows;
            }
            if (table === documentosWeb) {
              return webRows;
            }
            return [];
          }),
        })),
      })),
    })),
  }));

  return {
    db: { select } as unknown as AgentDb,
    calls,
    select,
  };
}

const sampleCvmRow: Omit<RetrievedCvmDoc, 'source'> = {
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

const sampleWebRow: Omit<RetrievedWebDoc, 'source'> = {
  id: 10,
  query: 'PETR4 dividendos',
  title: 'Petrobras anuncia dividendos',
  content: 'Conselho aprovou distribuição extraordinária.',
  sourceUrl: 'https://news.example.com/petr4-dividendos',
  fetchedAt: new Date('2025-01-01T00:00:00Z'),
  expiresAt: new Date('2025-01-08T00:00:00Z'),
  distance: 0.05,
};

describe('retrieveSimilar', () => {
  it('combina documentos CVM e web ordenados apenas pela distância com default 5', async () => {
    const farCvmRow = { ...sampleCvmRow, id: 2, distance: 0.3 };
    const midWebRow = { ...sampleWebRow, id: 11, distance: 0.2 };
    const { db, calls, select } = createFakeDb(
      [sampleCvmRow, farCvmRow],
      [sampleWebRow, midWebRow],
    );

    const result = await retrieveSimilar(db, [0.1, 0.2, 0.3]);

    expect(select).toHaveBeenCalledTimes(2);
    expect(calls).toEqual([
      { table: documentos, limit: DEFAULT_TOP_K },
      { table: documentosWeb, limit: DEFAULT_TOP_K },
    ]);
    expect(result).toEqual([
      { ...sampleWebRow, source: 'web' },
      { ...sampleCvmRow, source: 'cvm' },
      { ...midWebRow, source: 'web' },
      { ...farCvmRow, source: 'cvm' },
    ]);
  });

  it('limita o total combinado a topK mantendo os menores distances', async () => {
    const { db, calls } = createFakeDb(
      [
        { ...sampleCvmRow, id: 1, distance: 0.25 },
        { ...sampleCvmRow, id: 2, distance: 0.1 },
      ],
      [
        { ...sampleWebRow, id: 10, distance: 0.05 },
        { ...sampleWebRow, id: 11, distance: 0.4 },
      ],
    );

    const result = await retrieveSimilar(db, [0.1, 0.2], 2);

    expect(calls).toEqual([
      { table: documentos, limit: 2 },
      { table: documentosWeb, limit: 2 },
    ]);
    expect(
      result.map((doc) => ({ source: doc.source, id: doc.id, distance: doc.distance })),
    ).toEqual([
      { source: 'web', id: 10, distance: 0.05 },
      { source: 'cvm', id: 2, distance: 0.1 },
    ]);
  });

  it('retorna lista vazia sem consultar o banco quando topK <= 0 ou embedding vazio', async () => {
    const { db, select } = createFakeDb([sampleCvmRow], [sampleWebRow]);

    expect(await retrieveSimilar(db, [0.1], 0)).toEqual([]);
    expect(await retrieveSimilar(db, [], 5)).toEqual([]);
    expect(select).not.toHaveBeenCalled();
  });
});
