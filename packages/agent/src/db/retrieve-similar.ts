import { asc, cosineDistance, isNotNull, sql } from 'drizzle-orm';
import type { AgentDb } from './client.js';
import { documentos, type Documento } from './schema.js';

export const DEFAULT_TOP_K = 5;

export type RetrievedDoc = Omit<Documento, 'embedding'> & {
  distance: number;
};

/**
 * Busca os `topK` documentos mais próximos do embedding informado usando distância de cosseno.
 */
export async function retrieveSimilar(
  db: AgentDb,
  embedding: number[],
  topK = DEFAULT_TOP_K,
): Promise<RetrievedDoc[]> {
  if (topK <= 0 || embedding.length === 0) {
    return [];
  }

  const distance = sql<number>`${cosineDistance(documentos.embedding, embedding)}`;

  return db
    .select({
      id: documentos.id,
      ticker: documentos.ticker,
      companyName: documentos.companyName,
      setor: documentos.setor,
      period: documentos.period,
      periodEnd: documentos.periodEnd,
      receitaLiquida: documentos.receitaLiquida,
      lucroBruto: documentos.lucroBruto,
      lucroLiquido: documentos.lucroLiquido,
      ativoTotal: documentos.ativoTotal,
      patrimonioLiquido: documentos.patrimonioLiquido,
      caixaOperacional: documentos.caixaOperacional,
      sourceUrl: documentos.sourceUrl,
      fetchedAt: documentos.fetchedAt,
      paragraph: documentos.paragraph,
      distance,
    })
    .from(documentos)
    .where(isNotNull(documentos.embedding))
    .orderBy(asc(distance))
    .limit(topK);
}
