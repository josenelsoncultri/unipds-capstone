import { makeDemoFetchPage, makeDemoSearchProvider } from './demo.js';
import { buscarPagina } from './fetch-page.js';
import { makeGoogleCustomSearchProvider } from './google-custom-search.js';
import { comResiliencia } from './resilience.js';
import { makeSerperProvider } from './serper.js';
import type { FetchPageFn, SearchProvider } from './types.js';

export { DEFAULT_SEARCH_TIMEOUT_MS } from './types.js';
export type { FetchPageFn, SearchProvider, SearchResult } from './types.js';
export { makeDemoFetchPage, makeDemoSearchProvider } from './demo.js';
export { buscarPagina } from './fetch-page.js';
export { makeSerperProvider } from './serper.js';
export { makeGoogleCustomSearchProvider } from './google-custom-search.js';
export {
  CircuitOpenError,
  DEFAULT_ATRASO_BASE_MS,
  DEFAULT_LIMITE_FALHAS,
  DEFAULT_MAX_TENTATIVAS,
  DEFAULT_TEMPO_RESFRIAMENTO_MS,
  comResiliencia,
  type ResilienciaOptions,
} from './resilience.js';

const DEFAULT_PROVIDER = 'serper';

function isDemoMode(): boolean {
  return process.env.DEMO?.trim().toLowerCase() === 'true';
}

function requireEnv(name: string, provider: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Variável de ambiente ${name} não definida para SEARCH_PROVIDER=${provider}.`);
  }
  return value;
}

export function criarSearchProvider(): SearchProvider {
  if (isDemoMode()) {
    return makeDemoSearchProvider();
  }

  const provider = (process.env.SEARCH_PROVIDER?.trim() || DEFAULT_PROVIDER).toLowerCase();

  switch (provider) {
    case 'serper': {
      const apiKey = requireEnv('SERPER_API_KEY', 'serper');
      return comResiliencia(makeSerperProvider(apiKey));
    }
    case 'google': {
      const apiKey = requireEnv('GOOGLE_CSE_API_KEY', 'google');
      const cx = requireEnv('GOOGLE_CSE_CX', 'google');
      return comResiliencia(makeGoogleCustomSearchProvider(apiKey, cx));
    }
    default:
      throw new Error(
        `SEARCH_PROVIDER desconhecido: "${provider}". Valores suportados: serper, google.`,
      );
  }
}

export function criarBuscarPagina(): FetchPageFn {
  if (isDemoMode()) {
    return makeDemoFetchPage();
  }

  return buscarPagina;
}
