import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CircuitOpenError,
  comResiliencia,
  criarSearchProvider,
  type SearchProvider,
  type SearchResult,
} from './index.js';

const SAMPLE_RESULTS: SearchResult[] = [
  { title: 'Resultado', snippet: 'Resumo', url: 'https://example.com/r1' },
];

function createFakeClock(initialMs = 1_000) {
  let current = initialMs;
  return {
    agora: () => current,
    avancar(ms: number) {
      current += ms;
    },
  };
}

function createFakeWait() {
  const atrasos: number[] = [];
  const esperar = vi.fn(async (ms: number) => {
    atrasos.push(ms);
  });
  return { esperar, atrasos };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('comResiliencia', () => {
  it('retorna resultado na primeira tentativa sem aguardar backoff', async () => {
    const inner: SearchProvider = {
      search: vi.fn(async () => SAMPLE_RESULTS),
    };
    const { esperar, atrasos } = createFakeWait();

    const provider = comResiliencia(inner, { esperar });
    const results = await provider.search('PETR4');

    expect(results).toEqual(SAMPLE_RESULTS);
    expect(inner.search).toHaveBeenCalledTimes(1);
    expect(atrasos).toEqual([]);
  });

  it('faz retry com backoff exponencial até ter sucesso', async () => {
    const inner: SearchProvider = {
      search: vi
        .fn()
        .mockRejectedValueOnce(new Error('falha 1'))
        .mockRejectedValueOnce(new Error('falha 2'))
        .mockResolvedValueOnce(SAMPLE_RESULTS),
    };
    const { esperar, atrasos } = createFakeWait();

    const provider = comResiliencia(inner, {
      maxTentativas: 3,
      atrasoBaseMs: 250,
      esperar,
    });

    const results = await provider.search('VALE3');

    expect(results).toEqual(SAMPLE_RESULTS);
    expect(inner.search).toHaveBeenCalledTimes(3);
    expect(atrasos).toEqual([250, 500]);
  });

  it('propaga o último erro quando esgota todas as tentativas', async () => {
    const inner: SearchProvider = {
      search: vi
        .fn()
        .mockRejectedValueOnce(new Error('erro 1'))
        .mockRejectedValueOnce(new Error('erro 2'))
        .mockRejectedValueOnce(new Error('erro final')),
    };
    const { esperar, atrasos } = createFakeWait();

    const provider = comResiliencia(inner, {
      maxTentativas: 3,
      atrasoBaseMs: 100,
      limiteFalhas: 5,
      esperar,
    });

    await expect(provider.search('ITUB4')).rejects.toThrow('erro final');
    expect(inner.search).toHaveBeenCalledTimes(3);
    expect(atrasos).toEqual([100, 200]);
  });

  it('abre o circuito após falhas consecutivas e falha na hora sem chamar o provider', async () => {
    const inner: SearchProvider = {
      search: vi.fn(async () => {
        throw new Error('upstream down');
      }),
    };
    const clock = createFakeClock(10_000);
    const { esperar } = createFakeWait();

    const provider = comResiliencia(inner, {
      maxTentativas: 2,
      atrasoBaseMs: 50,
      limiteFalhas: 2,
      tempoResfriamentoMs: 30_000,
      esperar,
      agora: clock.agora,
    });

    await expect(provider.search('q1')).rejects.toThrow('upstream down');
    await expect(provider.search('q2')).rejects.toThrow('upstream down');
    expect(inner.search).toHaveBeenCalledTimes(4);

    // Circuito aberto: falha imediatamente sem chamar o provider
    clock.avancar(29_999);
    await expect(provider.search('q3')).rejects.toBeInstanceOf(CircuitOpenError);
    expect(inner.search).toHaveBeenCalledTimes(4);
  });

  it('permite sonda após tempo de resfriamento e fecha o circuito quando tem sucesso', async () => {
    const searchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('falha 1'))
      .mockRejectedValueOnce(new Error('falha 2'))
      .mockResolvedValueOnce(SAMPLE_RESULTS)
      .mockResolvedValueOnce(SAMPLE_RESULTS);
    const inner: SearchProvider = { search: searchMock };
    const clock = createFakeClock(0);
    const { esperar } = createFakeWait();

    const provider = comResiliencia(inner, {
      maxTentativas: 1,
      limiteFalhas: 2,
      tempoResfriamentoMs: 15_000,
      esperar,
      agora: clock.agora,
    });

    await expect(provider.search('q1')).rejects.toThrow('falha 1');
    await expect(provider.search('q2')).rejects.toThrow('falha 2');
    await expect(provider.search('q3')).rejects.toBeInstanceOf(CircuitOpenError);
    expect(searchMock).toHaveBeenCalledTimes(2);

    // Passa o tempo de resfriamento -> half-open -> sucesso fecha o circuito
    clock.avancar(15_000);
    await expect(provider.search('q4')).resolves.toEqual(SAMPLE_RESULTS);
    expect(searchMock).toHaveBeenCalledTimes(3);

    // Chamada seguinte continua funcionando normalmente
    await expect(provider.search('q5')).resolves.toEqual(SAMPLE_RESULTS);
    expect(searchMock).toHaveBeenCalledTimes(4);
  });

  it('reabre o circuito se a sonda em half-open falhar', async () => {
    const searchMock = vi.fn(async () => {
      throw new Error('ainda fora');
    });
    const inner: SearchProvider = { search: searchMock };
    const clock = createFakeClock(0);
    const { esperar } = createFakeWait();

    const provider = comResiliencia(inner, {
      maxTentativas: 3,
      limiteFalhas: 1,
      tempoResfriamentoMs: 10_000,
      esperar,
      agora: clock.agora,
    });

    // Abre o circuito após esgotar as 3 tentativas
    await expect(provider.search('q1')).rejects.toThrow('ainda fora');
    expect(searchMock).toHaveBeenCalledTimes(3);

    // Passa o resfriamento -> sonda faz apenas 1 tentativa e reabre o circuito
    clock.avancar(10_000);
    await expect(provider.search('q2')).rejects.toThrow('ainda fora');
    expect(searchMock).toHaveBeenCalledTimes(4);

    // Imediatamente após a falha da sonda, o circuito está aberto de novo
    await expect(provider.search('q3')).rejects.toBeInstanceOf(CircuitOpenError);
    expect(searchMock).toHaveBeenCalledTimes(4);
  });

  it('zera o contador de falhas consecutivas quando uma chamada tem sucesso', async () => {
    const searchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('falha isolada 1'))
      .mockResolvedValueOnce(SAMPLE_RESULTS)
      .mockRejectedValueOnce(new Error('falha isolada 2'))
      .mockResolvedValueOnce(SAMPLE_RESULTS);
    const inner: SearchProvider = { search: searchMock };
    const { esperar } = createFakeWait();

    const provider = comResiliencia(inner, {
      maxTentativas: 1,
      limiteFalhas: 2,
      esperar,
    });

    await expect(provider.search('q1')).rejects.toThrow('falha isolada 1');
    await expect(provider.search('q2')).resolves.toEqual(SAMPLE_RESULTS);
    await expect(provider.search('q3')).rejects.toThrow('falha isolada 2');
    await expect(provider.search('q4')).resolves.toEqual(SAMPLE_RESULTS);
    expect(searchMock).toHaveBeenCalledTimes(4);
  });
});

describe('criarSearchProvider com resiliência por padrão', () => {
  it('aplica retry por padrão para Serper', async () => {
    vi.useFakeTimers();
    vi.stubEnv('DEMO', 'false');
    vi.stubEnv('SEARCH_PROVIDER', 'serper');
    vi.stubEnv('SERPER_API_KEY', 'serper-key');

    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('timeout transiente'))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          organic: [{ title: 'Ok', snippet: 'Ok', link: 'https://example.com' }],
        }),
        text: async () => '',
      });
    vi.stubGlobal('fetch', fetchMock);

    const provider = criarSearchProvider();
    const promise = provider.search('PETR4');
    await vi.runAllTimersAsync();
    const results = await promise;

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(results).toEqual([{ title: 'Ok', snippet: 'Ok', url: 'https://example.com' }]);
    vi.useRealTimers();
  });

  it('aplica retry por padrão para Google Custom Search', async () => {
    vi.useFakeTimers();
    vi.stubEnv('DEMO', 'false');
    vi.stubEnv('SEARCH_PROVIDER', 'google');
    vi.stubEnv('GOOGLE_CSE_API_KEY', 'cse-key');
    vi.stubEnv('GOOGLE_CSE_CX', 'cse-id');

    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('erro de rede'))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          items: [{ title: 'Google Ok', snippet: 'Ok', link: 'https://example.com/g' }],
        }),
        text: async () => '',
      });
    vi.stubGlobal('fetch', fetchMock);

    const provider = criarSearchProvider();
    const promise = provider.search('ITUB4');
    await vi.runAllTimersAsync();
    const results = await promise;

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(results).toEqual([{ title: 'Google Ok', snippet: 'Ok', url: 'https://example.com/g' }]);
    vi.useRealTimers();
  });
});
