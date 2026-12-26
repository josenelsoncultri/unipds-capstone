import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NewDocumentoWeb } from '../db/schema.js';
import type { EmbeddingsClient } from '../embeddings/vertex.js';
import type { SearchProvider } from '../search/types.js';
import {
  buildSearchQueries,
  chunkText,
  extractReadableText,
  makeWebSearchNode,
} from './web-search.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('helpers de web_search', () => {
  it('monta uma query por aspecto faltante ou usa só a pergunta se vazia', () => {
    expect(buildSearchQueries('PETR4 lucro', ['dividendos', 'guidance'])).toEqual([
      'PETR4 lucro dividendos',
      'PETR4 lucro guidance',
    ]);
    expect(buildSearchQueries('  PETR4 lucro  ', [])).toEqual(['PETR4 lucro']);
    expect(buildSearchQueries('   ', ['guidance'])).toEqual([]);
  });

  it('extrai texto legível removendo scripts, estilos, comentários e tags HTML', () => {
    const html = `
      <html>
        <head><style>.a { color: red; }</style></head>
        <body>
          <!-- comentário -->
          <h1>Fato&nbsp;Relevante</h1>
          <script>alert('ignore')</script>
          <p>Lucro &amp; dividendos &quot;recordes&quot;.</p>
        </body>
      </html>
    `;

    expect(extractReadableText(html)).toBe('Fato Relevante Lucro & dividendos "recordes".');
  });

  it('divide texto em chunks de ~1000 caracteres com sobreposição de 100', () => {
    const text = 'a'.repeat(2300);
    const chunks = chunkText(text, 1000, 100);

    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(1000);
    expect(chunks[1]).toHaveLength(1000);
    expect(chunks[2]).toHaveLength(500);
    expect(chunks[0].slice(-100)).toBe(chunks[1].slice(0, 100));
  });
});

describe('makeWebSearchNode', () => {
  it('usa apenas os 3 primeiros resultados por query, gera embeddings e insere chunks com TTL', async () => {
    const fixedNow = new Date('2026-01-01T12:00:00Z');
    const expectedExpiresAt = new Date('2026-01-08T12:00:00Z');

    const searchProvider: SearchProvider = {
      search: vi.fn(async () => [
        { title: 'R1', snippet: 's1', url: 'https://example.com/1' },
        { title: 'R2', snippet: 's2', url: 'https://example.com/2' },
        { title: 'R3', snippet: 's3', url: 'https://example.com/3' },
        { title: 'R4', snippet: 's4', url: 'https://example.com/4' },
      ]),
    };

    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      text: async () => `<article>Conteúdo da página ${url}</article>`,
    }));
    vi.stubGlobal('fetch', fetchMock);

    const embeddings: EmbeddingsClient = {
      embedDocuments: vi.fn(async (texts: string[]) => texts.map((_, i) => [i + 0.1, 0.2])),
    };

    const inserted: NewDocumentoWeb[] = [];
    const insertWebDocs = vi.fn(async (docs: NewDocumentoWeb[]) => {
      inserted.push(...docs);
    });

    const webSearch = makeWebSearchNode(searchProvider, embeddings, insertWebDocs, {
      now: () => fixedNow,
    });

    const stateUpdate = await webSearch({
      question: 'PETR4 4T24',
      missingAspects: ['motivo da queda'],
    });

    expect(stateUpdate).toEqual({});
    expect(searchProvider.search).toHaveBeenCalledTimes(1);
    expect(searchProvider.search).toHaveBeenCalledWith('PETR4 4T24 motivo da queda');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock).not.toHaveBeenCalledWith('https://example.com/4', expect.anything());
    expect(insertWebDocs).toHaveBeenCalledTimes(1);
    expect(inserted).toHaveLength(3);
    expect(inserted[0]).toEqual({
      query: 'PETR4 4T24 motivo da queda',
      title: 'R1',
      content: 'Conteúdo da página https://example.com/1',
      sourceUrl: 'https://example.com/1',
      fetchedAt: fixedNow,
      expiresAt: expectedExpiresAt,
      embedding: [0.1, 0.2],
    });
  });

  it('usa apenas a pergunta quando missingAspects está vazia', async () => {
    const searchProvider: SearchProvider = {
      search: vi.fn(async () => []),
    };
    const embeddings: EmbeddingsClient = {
      embedDocuments: vi.fn(async () => []),
    };
    const insertWebDocs = vi.fn(async () => {});

    const webSearch = makeWebSearchNode(searchProvider, embeddings, insertWebDocs);
    await webSearch({ question: 'VALE3 dividendos', missingAspects: [] });

    expect(searchProvider.search).toHaveBeenCalledWith('VALE3 dividendos');
    expect(insertWebDocs).not.toHaveBeenCalled();
  });

  it('ignora páginas que falham (erro de rede, timeout ou HTTP não ok) sem derrubar o nó', async () => {
    const searchProvider: SearchProvider = {
      search: vi.fn(async () => [
        { title: 'Falha Rede', snippet: '', url: 'https://example.com/erro' },
        { title: 'HTTP 500', snippet: '', url: 'https://example.com/500' },
        { title: 'OK', snippet: '', url: 'https://example.com/ok' },
      ]),
    };

    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/erro')) {
        throw new Error('Timeout');
      }
      if (url.endsWith('/500')) {
        return { ok: false, status: 500, text: async () => 'Internal error' };
      }
      return { ok: true, status: 200, text: async () => '<p>Texto válido</p>' };
    });
    vi.stubGlobal('fetch', fetchMock);

    const embeddings: EmbeddingsClient = {
      embedDocuments: vi.fn(async () => [[0.9, 0.8]]),
    };

    const inserted: NewDocumentoWeb[] = [];
    const insertWebDocs = vi.fn(async (docs: NewDocumentoWeb[]) => {
      inserted.push(...docs);
    });

    const webSearch = makeWebSearchNode(searchProvider, embeddings, insertWebDocs, {
      ttlDays: 3,
    });

    await expect(webSearch({ question: 'ITUB4', missingAspects: ['notícia'] })).resolves.toEqual(
      {},
    );
    expect(inserted).toHaveLength(1);
    expect(inserted[0]?.title).toBe('OK');
    expect(inserted[0]?.content).toBe('Texto válido');
    expect(inserted[0]?.expiresAt.getTime() - inserted[0]!.fetchedAt.getTime()).toBe(
      3 * 24 * 60 * 60 * 1000,
    );
  });

  it('continua para a próxima query quando searchProvider.search falha em uma delas', async () => {
    const searchProvider: SearchProvider = {
      search: vi
        .fn()
        .mockRejectedValueOnce(new Error('Circuito aberto'))
        .mockResolvedValueOnce([
          { title: 'Segunda OK', snippet: '', url: 'https://example.com/2' },
        ]),
    };

    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => '<p>Conteúdo recuperado</p>',
    }));
    vi.stubGlobal('fetch', fetchMock);

    const embeddings: EmbeddingsClient = {
      embedDocuments: vi.fn(async () => [[0.5, 0.5]]),
    };
    const inserted: NewDocumentoWeb[] = [];
    const insertWebDocs = vi.fn(async (docs: NewDocumentoWeb[]) => {
      inserted.push(...docs);
    });

    const webSearch = makeWebSearchNode(searchProvider, embeddings, insertWebDocs);

    await expect(
      webSearch({ question: 'VALE3', missingAspects: ['falha', 'sucesso'] }),
    ).resolves.toEqual({});
    expect(searchProvider.search).toHaveBeenCalledTimes(2);
    expect(inserted).toHaveLength(1);
    expect(inserted[0]?.title).toBe('Segunda OK');
  });

  it('não insere documentos nem propaga erro quando todas as queries falham', async () => {
    const searchProvider: SearchProvider = {
      search: vi.fn(async () => {
        throw new Error('Serper fora do ar');
      }),
    };
    const embeddings: EmbeddingsClient = {
      embedDocuments: vi.fn(async () => []),
    };
    const insertWebDocs = vi.fn(async () => {});

    const webSearch = makeWebSearchNode(searchProvider, embeddings, insertWebDocs);

    await expect(webSearch({ question: 'PETR4', missingAspects: ['a', 'b'] })).resolves.toEqual({});
    expect(searchProvider.search).toHaveBeenCalledTimes(2);
    expect(insertWebDocs).not.toHaveBeenCalled();
  });
});
