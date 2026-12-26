import { DEFAULT_SEARCH_TIMEOUT_MS, type SearchProvider, type SearchResult } from './types.js';

const GOOGLE_CUSTOM_SEARCH_URL = 'https://www.googleapis.com/customsearch/v1';

interface GoogleCustomSearchItem {
  title?: string;
  snippet?: string;
  link?: string;
}

interface GoogleCustomSearchResponse {
  items?: GoogleCustomSearchItem[];
}

export function makeGoogleCustomSearchProvider(
  apiKey: string,
  cx: string,
  timeoutMs = DEFAULT_SEARCH_TIMEOUT_MS,
): SearchProvider {
  return {
    async search(query: string): Promise<SearchResult[]> {
      const url = new URL(GOOGLE_CUSTOM_SEARCH_URL);
      url.searchParams.set('key', apiKey);
      url.searchParams.set('cx', cx);
      url.searchParams.set('q', query);

      const response = await fetch(url.toString(), {
        method: 'GET',
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`Google Custom Search falhou (${response.status}): ${errorBody}`);
      }

      const data = (await response.json()) as GoogleCustomSearchResponse;
      return (data.items ?? []).map((item) => ({
        title: item.title ?? '',
        snippet: item.snippet ?? '',
        url: item.link ?? '',
      }));
    },
  };
}
