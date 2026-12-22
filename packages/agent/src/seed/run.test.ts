import { describe, expect, it, vi } from 'vitest';
import type { AgentDb } from '../db/client.js';
import type { EmbeddingsClient } from '../embeddings/vertex.js';
import { loadCorpusDocuments, seedDocumentos } from './run.js';

describe('seedDocumentos', () => {
  it('carrega e valida todos os documentos do corpus com zod', () => {
    const docs = loadCorpusDocuments();
    expect(docs.length).toBeGreaterThan(0);
    expect(docs[0]).toMatchObject({
      ticker: expect.any(String),
      companyName: expect.any(String),
      period: expect.any(String),
      paragraph: expect.any(String),
    });
  });

  it('gera embeddings em lotes de 10 e faz upsert via Drizzle', async () => {
    const docs = loadCorpusDocuments();
    const embedCalls: string[][] = [];

    const fakeEmbeddings: EmbeddingsClient = {
      embedDocuments: vi.fn(async (texts: string[]) => {
        embedCalls.push(texts);
        return texts.map(() => new Array<number>(768).fill(0.01));
      }),
    };

    const onConflictDoUpdate = vi.fn(async () => undefined);
    const values = vi.fn(() => ({ onConflictDoUpdate }));
    const insert = vi.fn(() => ({ values }));
    const fakeDb = { insert } as unknown as AgentDb;

    const total = await seedDocumentos({
      embeddings: fakeEmbeddings,
      db: fakeDb,
    });

    expect(total).toBe(docs.length);
    expect(embedCalls.length).toBe(Math.ceil(docs.length / 10));
    for (let i = 0; i < embedCalls.length - 1; i++) {
      expect(embedCalls[i]).toHaveLength(10);
    }
    expect(embedCalls[embedCalls.length - 1].length).toBeLessThanOrEqual(10);
    expect(insert).toHaveBeenCalledTimes(embedCalls.length);
    expect(onConflictDoUpdate).toHaveBeenCalledTimes(embedCalls.length);
  });
});
