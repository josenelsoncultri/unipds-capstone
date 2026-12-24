import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NewDocumentoWeb } from '../db/schema.js';
import type { EmbeddingsClient } from '../embeddings/vertex.js';
import { makeWebSearchNode } from '../nodes/web-search.js';
import {
  buscarPagina,
  criarBuscarPagina,
  criarSearchProvider,
  makeDemoFetchPage,
  makeDemoSearchProvider,
} from './index.js';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('makeDemoSearchProvider e makeDemoFetchPage', () => {
  it('casa Vale (B01/B02) por nome ou ticker em qualquer caixa e retorna HTML correspondente', async () => {
    const search = makeDemoSearchProvider();
    const fetchPage = makeDemoFetchPage();

    const byName = await search.search('Por que a receita da Vale caiu do 4T25 para o 1T26?');
    const byTicker = await search.search('VALE3 guidance produção minério');

    expect(byName.length).toBeGreaterThan(0);
    expect(byTicker).toEqual(byName);
    expect(byName[0]?.url).toContain('/vale/');

    const html = await fetchPage(byName[0]!.url, 1000);
    expect(html).toContain('Vale');
    expect(html).toContain('minério de ferro');
  });

  it('casa Petrobras (B03) por nome ou ticker', async () => {
    const search = makeDemoSearchProvider();
    const fetchPage = makeDemoFetchPage();

    const byName = await search.search(
      'Houve algum fato relevante recente envolvendo a Petrobras?',
    );
    const byTicker = await search.search('PETR4 fato relevante');

    expect(byName.length).toBeGreaterThan(0);
    expect(byTicker).toEqual(byName);
    expect(byName[0]?.url).toContain('/petrobras/');

    const html = await fetchPage(byName[0]!.url, 1000);
    expect(html).toContain('Petrobras');
    expect(html).toContain('Fato Relevante');
  });

  it('casa Klabin (B05) por nome ou ticker', async () => {
    const search = makeDemoSearchProvider();
    const fetchPage = makeDemoFetchPage();

    const byName = await search.search('O que motivou o prejuízo da Klabin no 1T26?');
    const byTicker = await search.search('klbn11 resultado 1t26');

    expect(byName.length).toBeGreaterThan(0);
    expect(byTicker).toEqual(byName);
    expect(byName[0]?.url).toContain('/klabin/');

    const html = await fetchPage(byName[0]!.url, 1000);
    expect(html).toContain('Klabin');
    expect(html).toContain('prejuízo');
  });

  it('cai na fixture genérica sem lançar erro para empresa/query não cadastrada', async () => {
    const search = makeDemoSearchProvider();
    const fetchPage = makeDemoFetchPage();

    const results = await search.search('Qual a posição de mercado da Totvs no setor de software?');
    expect(results).toHaveLength(1);
    expect(results[0]?.url).toContain('/generico/');

    const htmlForKnown = await fetchPage(results[0]!.url, 1000);
    expect(htmlForKnown).toContain('modo demonstração');

    const htmlForUnknown = await fetchPage('https://demo.local/nao-existe', 1000);
    expect(htmlForUnknown).toContain('modo demonstração');
  });
});

describe('factories com DEMO=true', () => {
  it('criarSearchProvider retorna provider demo sem exigir SERPER_API_KEY e sem chamar fetch', async () => {
    vi.stubEnv('DEMO', 'true');
    vi.stubEnv('SERPER_API_KEY', '');
    vi.stubEnv('GOOGLE_CSE_API_KEY', '');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const provider = criarSearchProvider();
    const results = await provider.search('Por que a receita da Vale caiu do 4T25 para o 1T26?');

    expect(results.length).toBeGreaterThan(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('criarBuscarPagina retorna fetch demo quando DEMO=true e buscarPagina real caso contrário', async () => {
    vi.stubEnv('DEMO', 'true');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const demoFetch = criarBuscarPagina();
    const html = await demoFetch('https://demo.local/klabin/resultado-1t26', 1000);
    expect(html).toContain('Klabin');
    expect(fetchMock).not.toHaveBeenCalled();

    vi.stubEnv('DEMO', 'false');
    expect(criarBuscarPagina()).toBe(buscarPagina);
  });

  it('makeWebSearchNode em DEMO=true persiste chunks sem fazer nenhuma chamada HTTP', async () => {
    vi.stubEnv('DEMO', 'true');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const embeddings: EmbeddingsClient = {
      embedDocuments: vi.fn(async (texts: string[]) => texts.map(() => [0.1, 0.2, 0.3])),
    };
    const inserted: NewDocumentoWeb[] = [];
    const insertWebDocs = vi.fn(async (docs: NewDocumentoWeb[]) => {
      inserted.push(...docs);
    });

    const node = makeWebSearchNode(criarSearchProvider(), embeddings, insertWebDocs);
    await node({
      question: 'Por que a receita da Vale caiu do 4T25 para o 1T26?',
      missingAspects: ['motivo qualitativo da queda'],
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(inserted.length).toBeGreaterThan(0);
    expect(inserted[0]?.sourceUrl).toContain('/vale/');
    expect(embeddings.embedDocuments).toHaveBeenCalled();
  });
});
