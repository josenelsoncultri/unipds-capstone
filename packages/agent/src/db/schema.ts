import {
  bigint,
  date,
  index,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  vector,
} from 'drizzle-orm/pg-core';

export const documentos = pgTable(
  'documentos',
  {
    id: serial('id').primaryKey(),
    ticker: text('ticker').notNull(),
    companyName: text('company_name').notNull(),
    setor: text('setor').notNull(),
    period: text('period').notNull(),
    periodEnd: date('period_end').notNull(),
    receitaLiquida: bigint('receita_liquida', { mode: 'number' }).notNull(),
    lucroBruto: bigint('lucro_bruto', { mode: 'number' }).notNull(),
    lucroLiquido: bigint('lucro_liquido', { mode: 'number' }).notNull(),
    ativoTotal: bigint('ativo_total', { mode: 'number' }).notNull(),
    patrimonioLiquido: bigint('patrimonio_liquido', { mode: 'number' }).notNull(),
    caixaOperacional: bigint('caixa_operacional', { mode: 'number' }).notNull(),
    sourceUrl: text('source_url').notNull(),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull(),
    paragraph: text('paragraph').notNull(),
    embedding: vector('embedding', { dimensions: 768 }),
  },
  (table) => [
    uniqueIndex('documentos_ticker_period_idx').on(table.ticker, table.period),
    index('documentos_embedding_hnsw_idx').using('hnsw', table.embedding.op('vector_cosine_ops')),
  ],
);

export type Documento = typeof documentos.$inferSelect;
export type NewDocumento = typeof documentos.$inferInsert;

export const documentosWeb = pgTable(
  'documentos_web',
  {
    id: serial('id').primaryKey(),
    query: text('query').notNull(),
    title: text('title').notNull(),
    content: text('content').notNull(),
    sourceUrl: text('source_url').notNull(),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    embedding: vector('embedding', { dimensions: 768 }),
  },
  (table) => [
    index('documentos_web_expires_at_idx').on(table.expiresAt),
    index('documentos_web_embedding_hnsw_idx').using(
      'hnsw',
      table.embedding.op('vector_cosine_ops'),
    ),
  ],
);

export type DocumentoWeb = typeof documentosWeb.$inferSelect;
export type NewDocumentoWeb = typeof documentosWeb.$inferInsert;
