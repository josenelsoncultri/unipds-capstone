import type { FetchPageFn } from './types.js';

/**
 * Busca o HTML bruto de uma URL com timeout via AbortSignal.
 * Retorna `undefined` em qualquer erro de rede, timeout ou resposta HTTP não ok.
 */
export const buscarPagina: FetchPageFn = async (
  url: string,
  timeoutMs: number,
): Promise<string | undefined> => {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      return undefined;
    }
    return await response.text();
  } catch {
    return undefined;
  }
};
