export const DEFAULT_DAILY_TOKEN_BUDGET = 1_000_000;

export interface TokenBudgetRecorder {
  record(tokens: number): void;
}

export interface DailyTokenBudget extends TokenBudgetRecorder {
  getUsed(): number;
  getLimit(): number;
  hasBudget(): boolean;
  reset(): void;
}

export interface CreateDailyTokenBudgetOptions {
  /** Limite diário de tokens. Quando omitido, lê `env.DAILY_TOKEN_BUDGET` em tempo de chamada. */
  maxTokens?: number;
  /** Relógio injetável para testes de virada do dia UTC. */
  now?: () => Date;
  /** Objeto de variáveis de ambiente usado quando `maxTokens` não é informado. */
  env?: NodeJS.ProcessEnv;
}

function getUtcDayKey(now: () => Date): string {
  return now().toISOString().slice(0, 10);
}

/**
 * Resolve o limite diário de tokens a partir de `DAILY_TOKEN_BUDGET`.
 */
export function resolveDailyTokenBudget(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.DAILY_TOKEN_BUDGET?.trim();
  if (!raw) {
    return DEFAULT_DAILY_TOKEN_BUDGET;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_DAILY_TOKEN_BUDGET;
}

/**
 * Cria um orçamento diário de tokens em memória que zera automaticamente na virada do dia UTC.
 * Deve ser alimentado pela mesma fonte de `usage_metadata` do callback de métricas — nunca por
 * uma segunda contagem separada.
 */
export function createDailyTokenBudget(
  options: CreateDailyTokenBudgetOptions = {},
): DailyTokenBudget {
  const now = options.now ?? (() => new Date());
  const env = options.env ?? process.env;

  let currentDay = getUtcDayKey(now);
  let usedTokens = 0;

  function rolloverIfNeeded(): void {
    const today = getUtcDayKey(now);
    if (today !== currentDay) {
      currentDay = today;
      usedTokens = 0;
    }
  }

  function getLimit(): number {
    return options.maxTokens ?? resolveDailyTokenBudget(env);
  }

  return {
    record(tokens: number): void {
      if (typeof tokens !== 'number' || !Number.isFinite(tokens) || tokens <= 0) {
        return;
      }
      rolloverIfNeeded();
      usedTokens += tokens;
    },

    getUsed(): number {
      rolloverIfNeeded();
      return usedTokens;
    },

    getLimit,

    hasBudget(): boolean {
      rolloverIfNeeded();
      return usedTokens < getLimit();
    },

    reset(): void {
      currentDay = getUtcDayKey(now);
      usedTokens = 0;
    },
  };
}

export const dailyTokenBudget: DailyTokenBudget = createDailyTokenBudget();
