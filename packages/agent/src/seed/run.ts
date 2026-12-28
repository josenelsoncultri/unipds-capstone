import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { createDb, type AgentDb } from '../db/client.js';
import { isDemoMode } from '../demo.js';
import { documentos, type NewDocumento } from '../db/schema.js';
import { criarEmbeddingsReal, type EmbeddingsClient } from '../embeddings/vertex.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DOCUMENTOS_DIR = path.resolve(HERE, '../../../corpus/data/documentos');
export const EMBEDDING_BATCH_SIZE = 10;

export const documentoCorpusSchema = z.object({
  ticker: z.string().min(1),
  companyName: z.string().min(1),
  setor: z.string().min(1),
  period: z.string().min(1),
  periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  receitaLiquida: z.number().int(),
  lucroBruto: z.number().int(),
  lucroLiquido: z.number().int(),
  ativoTotal: z.number().int(),
  patrimonioLiquido: z.number().int(),
  caixaOperacional: z.number().int(),
  sourceUrl: z.string().url(),
  fetchedAt: z.string().datetime(),
  paragraph: z.string().min(1),
});

export type DocumentoCorpus = z.infer<typeof documentoCorpusSchema>;

const documentosArquivoSchema = z.array(documentoCorpusSchema);

export function loadCorpusDocuments(documentosDir = DEFAULT_DOCUMENTOS_DIR): DocumentoCorpus[] {
  const files = readdirSync(documentosDir)
    .filter((file) => file.endsWith('.json'))
    .sort();

  const docs: DocumentoCorpus[] = [];
  for (const file of files) {
    const filePath = path.join(documentosDir, file);
    const raw: unknown = JSON.parse(readFileSync(filePath, 'utf-8'));
    const parsed = documentosArquivoSchema.parse(raw);
    docs.push(...parsed);
  }
  return docs;
}

export function chunkArray<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export async function upsertBatch(db: AgentDb, rows: NewDocumento[]): Promise<void> {
  await db
    .insert(documentos)
    .values(rows)
    .onConflictDoUpdate({
      target: [documentos.ticker, documentos.period],
      set: {
        companyName: sql`excluded.company_name`,
        setor: sql`excluded.setor`,
        periodEnd: sql`excluded.period_end`,
        receitaLiquida: sql`excluded.receita_liquida`,
        lucroBruto: sql`excluded.lucro_bruto`,
        lucroLiquido: sql`excluded.lucro_liquido`,
        ativoTotal: sql`excluded.ativo_total`,
        patrimonioLiquido: sql`excluded.patrimonio_liquido`,
        caixaOperacional: sql`excluded.caixa_operacional`,
        sourceUrl: sql`excluded.source_url`,
        fetchedAt: sql`excluded.fetched_at`,
        paragraph: sql`excluded.paragraph`,
        embedding: sql`excluded.embedding`,
      },
    });
}

export interface SeedOptions {
  documentosDir?: string;
  embeddings?: EmbeddingsClient;
  db?: AgentDb;
  batchSize?: number;
}

export async function seedDocumentos(options: SeedOptions = {}): Promise<number> {
  const docs = loadCorpusDocuments(options.documentosDir ?? DEFAULT_DOCUMENTOS_DIR);
  if (docs.length === 0) {
    console.warn('Nenhum documento encontrado para seed.');
    return 0;
  }

  if (!options.embeddings && isDemoMode()) {
    throw new Error('Seed real não pode ser executado em modo DEMO=true.');
  }

  const embeddings = options.embeddings ?? criarEmbeddingsReal();
  const batchSize = options.batchSize ?? EMBEDDING_BATCH_SIZE;
  const ownDb = options.db ? undefined : createDb();
  const db = options.db ?? ownDb!.db;

  try {
    const batches = chunkArray(docs, batchSize);
    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i];
      const vectors = await embeddings.embedDocuments(batch.map((doc) => doc.paragraph));

      if (vectors.length !== batch.length) {
        throw new Error(
          `Quantidade de embeddings retornada (${vectors.length}) difere do lote (${batch.length}).`,
        );
      }

      const rows: NewDocumento[] = batch.map((doc, idx) => ({
        ticker: doc.ticker,
        companyName: doc.companyName,
        setor: doc.setor,
        period: doc.period,
        periodEnd: doc.periodEnd,
        receitaLiquida: doc.receitaLiquida,
        lucroBruto: doc.lucroBruto,
        lucroLiquido: doc.lucroLiquido,
        ativoTotal: doc.ativoTotal,
        patrimonioLiquido: doc.patrimonioLiquido,
        caixaOperacional: doc.caixaOperacional,
        sourceUrl: doc.sourceUrl,
        fetchedAt: new Date(doc.fetchedAt),
        paragraph: doc.paragraph,
        embedding: vectors[idx],
      }));

      await upsertBatch(db, rows);
      console.log(`Lote ${i + 1}/${batches.length}: ${batch.length} documento(s) processado(s).`);
    }

    return docs.length;
  } finally {
    await ownDb?.pool.end();
  }
}

const executadoDiretamente =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (executadoDiretamente) {
  seedDocumentos()
    .then((total) => {
      console.log(`Seed concluído: ${total} documento(s) inserido(s)/atualizado(s).`);
    })
    .catch((erro) => {
      console.error('Erro ao executar seed:', erro);
      process.exitCode = 1;
    });
}
