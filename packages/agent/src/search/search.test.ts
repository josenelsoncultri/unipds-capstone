import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SEARCH_TIMEOUT_MS,
  criarSearchProvider,
  makeGoogleCustomSearchProvider,
  makeSerperProvider,
} from './index.js';

function mockFetchJson(body: unknown, init?: { ok?: boolean; status?: number }) {
  const ok = init?.ok ?? true;
  const status = init?.status ?? (ok ? 200 : 500);
  const fetchMock = vi.fn(async () => ({
    ok,
    status,
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('makeSerperProvider', () => {
  it('chama POST google.serper.dev/search com X-API-KEY e mapeia organic[]', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
    const fetchMock = mockFetchJson({
      organic: [
        {
          title: 'Petrobras 4T24',
          snippet: 'Lucro líquido e dividendos do trimestre.',
          link: 'https://example.com/petr4-4t24',
        },
        {
          title: 'Resultado Vale',
          snippet: 'Destaques operacionais.',
          link: 'https://example.com/vale3',
        },
      ],
    });

    const provider = makeSerperProvider('serper-test-key');
    const results = await provider.search('PETR4 lucro 4T24');

    expect(timeoutSpy).toHaveBeenCalledWith(DEFAULT_SEARCH_TIMEOUT_MS);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('https://google.serper.dev/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': 'serper-test-key',
      },
      body: JSON.stringify({ q: 'PETR4 lucro 4T24' }),
      signal: expect.any(AbortSignal),
    });
    expect(results).toEqual([
      {
        title: 'Petrobras 4T24',
        snippet: 'Lucro líquido e dividendos do trimestre.',
        url: 'https://example.com/petr4-4t24',
      },
      {
        title: 'Resultado Vale',
        snippet: 'Destaques operacionais.',
        url: 'https://example.com/vale3',
      },
    ]);
  });

  it('retorna lista vazia quando organic está ausente', async () => {
    mockFetchJson({});

    const provider = makeSerperProvider('serper-test-key');
    await expect(provider.search('sem resultados')).resolves.toEqual([]);
  });

  it('lança erro claro quando a resposta HTTP não é ok', async () => {
    mockFetchJson('Unauthorized', { ok: false, status: 401 });

    const provider = makeSerperProvider('chave-invalida');
    await expect(provider.search('PETR4')).rejects.toThrow(
      'Serper search falhou (401): Unauthorized',
    );
  });
});

describe('makeGoogleCustomSearchProvider', () => {
  it('chama GET googleapis.com/customsearch/v1 com key, cx, q e mapeia items[]', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
    const fetchMock = mockFetchJson({
      items: [
        {
          title: 'Fato Relevante ITUB4',
          snippet: 'Comunicado ao mercado sobre JCP.',
          link: 'https://example.com/itub4',
        },
      ],
    });

    const provider = makeGoogleCustomSearchProvider('google-test-key', 'cse-123');
    const results = await provider.search('ITUB4 fato relevante');

    expect(timeoutSpy).toHaveBeenCalledWith(DEFAULT_SEARCH_TIMEOUT_MS);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const parsedUrl = new URL(calledUrl);
    expect(parsedUrl.origin + parsedUrl.pathname).toBe(
      'https://www.googleapis.com/customsearch/v1',
    );
    expect(parsedUrl.searchParams.get('key')).toBe('google-test-key');
    expect(parsedUrl.searchParams.get('cx')).toBe('cse-123');
    expect(parsedUrl.searchParams.get('q')).toBe('ITUB4 fato relevante');
    expect(calledInit).toEqual({
      method: 'GET',
      signal: expect.any(AbortSignal),
    });
    expect(results).toEqual([
      {
        title: 'Fato Relevante ITUB4',
        snippet: 'Comunicado ao mercado sobre JCP.',
        url: 'https://example.com/itub4',
      },
    ]);
  });

  it('retorna lista vazia quando items está ausente', async () => {
    mockFetchJson({});

    const provider = makeGoogleCustomSearchProvider('google-test-key', 'cse-123');
    await expect(provider.search('sem resultados')).resolves.toEqual([]);
  });

  it('lança erro claro quando a resposta HTTP não é ok', async () => {
    mockFetchJson('Quota exceeded', { ok: false, status: 429 });

    const provider = makeGoogleCustomSearchProvider('google-test-key', 'cse-123');
    await expect(provider.search('ITUB4')).rejects.toThrow(
      'Google Custom Search falhou (429): Quota exceeded',
    );
  });
});

describe('criarSearchProvider', () => {
  it('usa serper como padrão quando SEARCH_PROVIDER não está definida', async () => {
    vi.stubEnv('SEARCH_PROVIDER', '');
    vi.stubEnv('SERPER_API_KEY', 'default-serper-key');
    const fetchMock = mockFetchJson({ organic: [] });

    const provider = criarSearchProvider();
    await provider.search('BBDC4');

    expect(fetchMock).toHaveBeenCalledWith(
      'https://google.serper.dev/search',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'X-API-KEY': 'default-serper-key' }),
      }),
    );
  });

  it('lança erro claro quando SERPER_API_KEY está ausente', () => {
    vi.stubEnv('SEARCH_PROVIDER', 'serper');
    vi.stubEnv('SERPER_API_KEY', '');

    expect(() => criarSearchProvider()).toThrow('SERPER_API_KEY');
  });

  it('cria provider google quando SEARCH_PROVIDER=google com chave e cx', async () => {
    vi.stubEnv('SEARCH_PROVIDER', 'google');
    vi.stubEnv('GOOGLE_CSE_API_KEY', 'cse-key');
    vi.stubEnv('GOOGLE_CSE_CX', 'cse-id');
    const fetchMock = mockFetchJson({ items: [] });

    const provider = criarSearchProvider();
    await provider.search('WEGE3');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl] = fetchMock.mock.calls[0] as unknown as [string];
    const parsedUrl = new URL(calledUrl);
    expect(parsedUrl.origin + parsedUrl.pathname).toBe(
      'https://www.googleapis.com/customsearch/v1',
    );
    expect(parsedUrl.searchParams.get('key')).toBe('cse-key');
    expect(parsedUrl.searchParams.get('cx')).toBe('cse-id');
  });

  it('lança erro claro quando GOOGLE_CSE_API_KEY ou GOOGLE_CSE_CX está ausente', () => {
    vi.stubEnv('SEARCH_PROVIDER', 'google');
    vi.stubEnv('GOOGLE_CSE_API_KEY', '');
    vi.stubEnv('GOOGLE_CSE_CX', 'cse-id');
    expect(() => criarSearchProvider()).toThrow('GOOGLE_CSE_API_KEY');

    vi.stubEnv('GOOGLE_CSE_API_KEY', 'cse-key');
    vi.stubEnv('GOOGLE_CSE_CX', '');
    expect(() => criarSearchProvider()).toThrow('GOOGLE_CSE_CX');
  });

  it('lança erro claro quando SEARCH_PROVIDER é desconhecido', () => {
    vi.stubEnv('SEARCH_PROVIDER', 'bing');

    expect(() => criarSearchProvider()).toThrow('SEARCH_PROVIDER desconhecido: "bing"');
  });
});
