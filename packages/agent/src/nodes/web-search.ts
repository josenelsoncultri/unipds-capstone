import type { AgentDb } from '../db/client.js';
import { documentosWeb, type NewDocumentoWeb } from '../db/schema.js';
import type { EmbeddingsClient } from '../embeddings/vertex.js';
import { criarBuscarPagina } from '../search/index.js';
import type { FetchPageFn, SearchProvider } from '../search/types.js';

export const DEFAULT_MAX_RESULTS_PER_QUERY = 3;
export const DEFAULT_FETCH_TIMEOUT_MS = 10_000;
export const DEFAULT_CHUNK_SIZE = 1000;
export const DEFAULT_CHUNK_OVERLAP = 100;
export const DEFAULT_TTL_DAYS = 7;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type InsertWebDocsFn = (docs: NewDocumentoWeb[]) => Promise<void>;

export interface WebSearchOptions {
  maxResultsPerQuery?: number;
  fetchTimeoutMs?: number;
  chunkSize?: number;
  chunkOverlap?: number;
  ttlDays?: number;
  now?: () => Date;
  fetchPage?: FetchPageFn;
}

export interface WebSearchState {
  question: string;
  missingAspects: string[];
}

export function makeInsertWebDocs(db: AgentDb): InsertWebDocsFn {
  return async (docs: NewDocumentoWeb[]): Promise<void> => {
    if (docs.length === 0) return;
    await db.insert(documentosWeb).values(docs);
  };
}

export function buildSearchQueries(question: string, missingAspects: string[]): string[] {
  const trimmedQuestion = question.trim();
  if (!trimmedQuestion) return [];

  const aspects = missingAspects.map((aspect) => aspect.trim()).filter(Boolean);
  if (aspects.length === 0) {
    return [trimmedQuestion];
  }

  return aspects.map((aspect) => `${trimmedQuestion} ${aspect}`);
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_match, dec: string) => String.fromCodePoint(parseInt(dec, 10)));
}

export function extractReadableText(html: string): string {
  const withoutNoise = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');

  return decodeHtmlEntities(withoutNoise).replace(/\s+/g, ' ').trim();
}

export function chunkText(
  text: string,
  chunkSize = DEFAULT_CHUNK_SIZE,
  chunkOverlap = DEFAULT_CHUNK_OVERLAP,
): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  if (cleaned.length <= chunkSize) return [cleaned];

  const step = Math.max(1, chunkSize - chunkOverlap);
  const chunks: string[] = [];

  for (let start = 0; start < cleaned.length; start += step) {
    const end = Math.min(start + chunkSize, cleaned.length);
    const chunk = cleaned.slice(start, end).trim();
    if (chunk) {
      chunks.push(chunk);
    }
    if (end >= cleaned.length) {
      break;
    }
  }

  return chunks;
}

/**
 * Cria o nó `web_search` do grafo: busca na web os aspectos faltantes, extrai texto legível
 * das páginas com timeout, divide em chunks com sobreposição, gera embeddings e persiste na
 * tabela `documentos_web` com expiração baseada em TTL.
 */
export function makeWebSearchNode(
  searchProvider: SearchProvider,
  embeddings: EmbeddingsClient,
  insertWebDocs: InsertWebDocsFn,
  options: WebSearchOptions = {},
) {
  const maxResultsPerQuery = options.maxResultsPerQuery ?? DEFAULT_MAX_RESULTS_PER_QUERY;
  const fetchTimeoutMs = options.fetchTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const chunkSize = options.chunkSize ?? DEFAULT_CHUNK_SIZE;
  const chunkOverlap = options.chunkOverlap ?? DEFAULT_CHUNK_OVERLAP;
  const ttlDays = options.ttlDays ?? DEFAULT_TTL_DAYS;
  const getNow = options.now ?? (() => new Date());
  const fetchPage = options.fetchPage ?? criarBuscarPagina();

  return async (state: WebSearchState): Promise<Record<string, never>> => {
    const queries = buildSearchQueries(state.question, state.missingAspects);
    if (queries.length === 0) {
      return {};
    }

    const fetchedAt = getNow();
    const expiresAt = new Date(fetchedAt.getTime() + ttlDays * MS_PER_DAY);
    const docsToInsert: NewDocumentoWeb[] = [];

    for (const query of queries) {
      let results;
      try {
        results = (await searchProvider.search(query)).slice(0, maxResultsPerQuery);
      } catch {
        continue;
      }

      for (const result of results) {
        const html = await fetchPage(result.url, fetchTimeoutMs);
        if (html === undefined) {
          continue;
        }

        const text = extractReadableText(html);
        const chunks = chunkText(text, chunkSize, chunkOverlap);
        if (chunks.length === 0) {
          continue;
        }

        const vectors = await embeddings.embedDocuments(chunks);
        for (let i = 0; i < chunks.length; i += 1) {
          const chunk = chunks[i];
          const embedding = vectors[i];
          if (!chunk || !embedding) {
            continue;
          }

          docsToInsert.push({
            query,
            title: result.title,
            content: chunk,
            sourceUrl: result.url,
            fetchedAt,
            expiresAt,
            embedding,
          });
        }
      }
    }

    if (docsToInsert.length > 0) {
      await insertWebDocs(docsToInsert);
    }

    return {};
  };
}
