import { makeGoogleCustomSearchProvider } from './google-custom-search.js';
import { makeSerperProvider } from './serper.js';
import type { SearchProvider } from './types.js';

export type { SearchProvider, SearchResult } from './types.js';
export { makeSerperProvider } from './serper.js';
export { makeGoogleCustomSearchProvider } from './google-custom-search.js';

const DEFAULT_PROVIDER = 'serper';

function requireEnv(name: string, provider: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Variável de ambiente ${name} não definida para SEARCH_PROVIDER=${provider}.`);
  }
  return value;
}

export function criarSearchProvider(): SearchProvider {
  const provider = (process.env.SEARCH_PROVIDER?.trim() || DEFAULT_PROVIDER).toLowerCase();

  switch (provider) {
    case 'serper': {
      const apiKey = requireEnv('SERPER_API_KEY', 'serper');
      return makeSerperProvider(apiKey);
    }
    case 'google': {
      const apiKey = requireEnv('GOOGLE_CSE_API_KEY', 'google');
      const cx = requireEnv('GOOGLE_CSE_CX', 'google');
      return makeGoogleCustomSearchProvider(apiKey, cx);
    }
    default:
      throw new Error(
        `SEARCH_PROVIDER desconhecido: "${provider}". Valores suportados: serper, google.`,
      );
  }
}
