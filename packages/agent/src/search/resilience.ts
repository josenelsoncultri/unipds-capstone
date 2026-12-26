import type { SearchProvider, SearchResult } from './types.js';

export const DEFAULT_MAX_TENTATIVAS = 3;
export const DEFAULT_ATRASO_BASE_MS = 200;
export const DEFAULT_LIMITE_FALHAS = 3;
export const DEFAULT_TEMPO_RESFRIAMENTO_MS = 30_000;

export class CircuitOpenError extends Error {
  constructor(message = 'Circuito aberto: provedor de busca temporariamente indisponível.') {
    super(message);
    this.name = 'CircuitOpenError';
  }
}

export interface ResilienciaOptions {
  /** Número máximo de tentativas por chamada (incluindo a primeira). Padrão: 3. */
  maxTentativas?: number;
  /** Atraso base em ms para backoff exponencial (`atrasoBaseMs * 2^(tentativa - 1)`). Padrão: 200. */
  atrasoBaseMs?: number;
  /** Falhas consecutivas necessárias para abrir o circuito. Padrão: 3. */
  limiteFalhas?: number;
  /** Tempo de resfriamento em ms antes de permitir uma nova tentativa (half-open). Padrão: 30_000. */
  tempoResfriamentoMs?: number;
  /** Função de espera injetável (para testes sem delay real). */
  esperar?: (ms: number) => Promise<void>;
  /** Relógio injetável em ms (para testes do circuit breaker). */
  agora?: () => number;
}

const esperarPadrao = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * Envolve um `SearchProvider` com retry + backoff exponencial e circuit breaker.
 *
 * - Circuito fechado: executa até `maxTentativas` com backoff exponencial. Sucesso zera o
 *   contador de falhas consecutivas; esgotar tentativas incrementa o contador e abre o circuito
 *   quando atinge `limiteFalhas`.
 * - Circuito aberto: falha imediatamente com `CircuitOpenError` sem chamar o provider até que
 *   `tempoResfriamentoMs` tenha decorrido.
 * - Half-open (após resfriamento): permite uma tentativa única (sonda). Sucesso fecha o circuito;
 *   falha reabre o circuito por mais `tempoResfriamentoMs`.
 */
export function comResiliencia(
  provider: SearchProvider,
  options: ResilienciaOptions = {},
): SearchProvider {
  const maxTentativas = Math.max(1, options.maxTentativas ?? DEFAULT_MAX_TENTATIVAS);
  const atrasoBaseMs = options.atrasoBaseMs ?? DEFAULT_ATRASO_BASE_MS;
  const limiteFalhas = Math.max(1, options.limiteFalhas ?? DEFAULT_LIMITE_FALHAS);
  const tempoResfriamentoMs = options.tempoResfriamentoMs ?? DEFAULT_TEMPO_RESFRIAMENTO_MS;
  const esperar = options.esperar ?? esperarPadrao;
  const agora = options.agora ?? Date.now;

  let falhasConsecutivas = 0;
  let abertoEm: number | undefined;

  return {
    async search(query: string): Promise<SearchResult[]> {
      let emHalfOpen = false;

      if (abertoEm !== undefined) {
        if (agora() - abertoEm < tempoResfriamentoMs) {
          throw new CircuitOpenError();
        }
        emHalfOpen = true;
      }

      const tentativasPermitidas = emHalfOpen ? 1 : maxTentativas;
      let ultimoErro: unknown;

      for (let tentativa = 0; tentativa < tentativasPermitidas; tentativa += 1) {
        try {
          const results = await provider.search(query);
          falhasConsecutivas = 0;
          abertoEm = undefined;
          return results;
        } catch (err) {
          ultimoErro = err;
          if (tentativa < tentativasPermitidas - 1) {
            await esperar(atrasoBaseMs * 2 ** tentativa);
          }
        }
      }

      falhasConsecutivas += 1;
      if (emHalfOpen || falhasConsecutivas >= limiteFalhas) {
        abertoEm = agora();
      }

      throw ultimoErro;
    },
  };
}
