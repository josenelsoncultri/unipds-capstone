export const DEFAULT_SEARCH_TIMEOUT_MS = 10_000;

export interface SearchResult {
  title: string;
  snippet: string;
  url: string;
}

export interface SearchProvider {
  search(query: string): Promise<SearchResult[]>;
}

/** Busca o HTML de uma página com timeout. Retorna `undefined` em falha de rede, timeout ou HTTP não ok. */
export type FetchPageFn = (url: string, timeoutMs: number) => Promise<string | undefined>;
