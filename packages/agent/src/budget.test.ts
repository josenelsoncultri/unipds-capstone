import { Registry } from 'prom-client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDailyTokenBudget, DEFAULT_DAILY_TOKEN_BUDGET } from './budget.js';
import { createMetricsCounters, criarMetricsCallback } from './metrics.js';

describe('budget (orçamento diário de tokens em memória)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('acumula tokens e zera automaticamente na virada do dia UTC', () => {
    let current = new Date('2026-12-29T23:59:50.000Z');
    const budget = createDailyTokenBudget({
      maxTokens: 1_000,
      now: () => current,
    });

    expect(budget.hasBudget()).toBe(true);
    budget.record(600);
    expect(budget.getUsed()).toBe(600);
    expect(budget.hasBudget()).toBe(true);

    budget.record(400);
    expect(budget.getUsed()).toBe(1_000);
    expect(budget.hasBudget()).toBe(false);

    // Ainda no mesmo dia UTC
    current = new Date('2026-12-29T23:59:59.999Z');
    expect(budget.hasBudget()).toBe(false);

    // Virou o dia em UTC
    current = new Date('2026-12-30T00:00:00.000Z');
    expect(budget.getUsed()).toBe(0);
    expect(budget.hasBudget()).toBe(true);
  });

  it('lê DAILY_TOKEN_BUDGET do ambiente com fallback padrão', () => {
    const env: NodeJS.ProcessEnv = {};
    const budget = createDailyTokenBudget({ env });

    expect(budget.getLimit()).toBe(DEFAULT_DAILY_TOKEN_BUDGET);

    env.DAILY_TOKEN_BUDGET = '2500';
    expect(budget.getLimit()).toBe(2500);

    env.DAILY_TOKEN_BUDGET = 'invalido';
    expect(budget.getLimit()).toBe(DEFAULT_DAILY_TOKEN_BUDGET);
  });

  it('é alimentado pela mesma fonte de usage_metadata do callback de métricas', async () => {
    const { registry, llmTokensTotal, llmCostUsdTotal } = createMetricsCounters(new Registry());
    const budget = createDailyTokenBudget({ maxTokens: 1_000 });
    const callback = criarMetricsCallback({
      tokensCounter: llmTokensTotal,
      costCounter: llmCostUsdTotal,
      budget,
    });

    callback.handleChatModelStart({}, [], 'run-1', undefined, undefined, undefined, {
      langgraph_node: 'answer',
      ls_model_name: 'gemini-3.6-flash',
    });
    callback.handleLLMEnd(
      {
        generations: [
          [
            {
              message: {
                usage_metadata: { input_tokens: 700, output_tokens: 300, total_tokens: 1_000 },
              },
            },
          ],
        ],
      },
      'run-1',
    );

    expect(budget.getUsed()).toBe(1_000);
    expect(budget.hasBudget()).toBe(false);

    const tokenMetric = await registry.getSingleMetric('llm_tokens_total')?.get();
    const totalFromCounter = tokenMetric?.values.reduce((sum, entry) => sum + entry.value, 0);
    expect(totalFromCounter).toBe(budget.getUsed());
  });
});
