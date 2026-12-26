import { DEFAULT_SEARCH_TIMEOUT_MS, type SearchProvider, type SearchResult } from './types.js';

const SERPER_API_URL = 'https://google.serper.dev/search';

interface SerperOrganicItem {
  title?: string;
  snippet?: string;
  link?: string;
}

interface SerperResponse {
  organic?: SerperOrganicItem[];
}

export function makeSerperProvider(
  apiKey: string,
  timeoutMs = DEFAULT_SEARCH_TIMEOUT_MS,
): SearchProvider {
  return {
    async search(query: string): Promise<SearchResult[]> {
      const response = await fetch(SERPER_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-KEY': apiKey,
        },
        body: JSON.stringify({ q: query }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`Serper search falhou (${response.status}): ${errorBody}`);
      }

      const data = (await response.json()) as SerperResponse;
      return (data.organic ?? []).map((item) => ({
        title: item.title ?? '',
        snippet: item.snippet ?? '',
        url: item.link ?? '',
      }));
    },
  };
}
