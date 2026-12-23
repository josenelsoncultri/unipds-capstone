import { and, asc, cosineDistance, gt, isNotNull, sql } from 'drizzle-orm';
import type { AgentDb } from './client.js';
import { documentos, documentosWeb, type Documento, type DocumentoWeb } from './schema.js';

export const DEFAULT_TOP_K = 5;

export type RetrievedCvmDoc = Omit<Documento, 'embedding'> & {
  source: 'cvm';
  distance: number;
};

export type RetrievedWebDoc = Omit<DocumentoWeb, 'embedding'> & {
  source: 'web';
  distance: number;
};

export type RetrievedDoc = RetrievedCvmDoc | RetrievedWebDoc;

/**
 * Busca os `topK` documentos mais próximos do embedding informado combinando o corpus CVM
 * (`documentos`) e os chunks da web não expirados (`documentos_web`), ordenados apenas por distância.
 */
export async function retrieveSimilar(
  db: AgentDb,
  embedding: number[],
  topK = DEFAULT_TOP_K,
  now = new Date(),
): Promise<RetrievedDoc[]> {
  if (topK <= 0 || embedding.length === 0) {
    return [];
  }

  const cvmDistance = sql<number>`${cosineDistance(documentos.embedding, embedding)}`;
  const webDistance = sql<number>`${cosineDistance(documentosWeb.embedding, embedding)}`;

  const [cvmRows, webRows] = await Promise.all([
    db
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
        distance: cvmDistance,
      })
      .from(documentos)
      .where(isNotNull(documentos.embedding))
      .orderBy(asc(cvmDistance))
      .limit(topK),
    db
      .select({
        id: documentosWeb.id,
        query: documentosWeb.query,
        title: documentosWeb.title,
        content: documentosWeb.content,
        sourceUrl: documentosWeb.sourceUrl,
        fetchedAt: documentosWeb.fetchedAt,
        expiresAt: documentosWeb.expiresAt,
        distance: webDistance,
      })
      .from(documentosWeb)
      .where(and(isNotNull(documentosWeb.embedding), gt(documentosWeb.expiresAt, now)))
      .orderBy(asc(webDistance))
      .limit(topK),
  ]);

  const cvmDocs: RetrievedCvmDoc[] = cvmRows.map((row) => ({ ...row, source: 'cvm' }));
  const webDocs: RetrievedWebDoc[] = webRows.map((row) => ({ ...row, source: 'web' }));

  return [...cvmDocs, ...webDocs].sort((a, b) => a.distance - b.distance).slice(0, topK);
}
