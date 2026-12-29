import rateLimit, { type RateLimitPluginOptions } from '@fastify/rate-limit';
import {
  dailyTokenBudget as defaultDailyTokenBudget,
  metricsRegistry as defaultMetricsRegistry,
} from '@hero/agent';
import { mcpHttpPlugin, type GetGraph as GetMcpGraph } from '@hero/mcp-server';
import Fastify from 'fastify';
import { checkDatabase as defaultCheckDatabase } from './db.js';
import { errorHandler } from './error-handler.js';
import chatRoute, { type GetGraph as GetChatGraph, type TokenBudgetLike } from './routes/chat.js';
import healthRoute from './routes/health.js';
import metricsRoute, { type MetricsRegistryLike } from './routes/metrics.js';

export const DEFAULT_RATE_LIMIT_MAX = 30;
export const DEFAULT_RATE_LIMIT_WINDOW = '1 minute';

/**
 * Calcula as opções do `@fastify/rate-limit` em tempo de execução (chamada dentro de `build()`),
 * permitindo alterar `RATE_LIMIT_MAX`/`RATE_LIMIT_WINDOW` via env var em testes ou produção.
 */
export function getRateLimitOptions(
  env: NodeJS.ProcessEnv = process.env,
): RateLimitPluginOptions {
  const rawMax = env.RATE_LIMIT_MAX?.trim();
  const parsedMax = rawMax ? Number.parseInt(rawMax, 10) : NaN;
  const max = Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : DEFAULT_RATE_LIMIT_MAX;

  const rawWindow = env.RATE_LIMIT_WINDOW?.trim();
  const timeWindow = rawWindow
    ? /^\d+$/.test(rawWindow)
      ? Number.parseInt(rawWindow, 10)
      : rawWindow
    : DEFAULT_RATE_LIMIT_WINDOW;

  return {
    global: true,
    max,
    timeWindow,
    errorResponseBuilder(_request, context) {
      const error = new Error(
        `Limite de ${context.max} requisições por ${context.after} atingido.`,
      ) as Error & { statusCode: number };
      error.statusCode = 429;
      return error;
    },
  };
}

export interface BuildOptions {
  checkDatabase?: () => Promise<boolean>;
  getChatGraph?: GetChatGraph;
  getMcpGraph?: GetMcpGraph;
  metricsRegistry?: MetricsRegistryLike;
  tokenBudget?: TokenBudgetLike;
}

export function build({
  checkDatabase = defaultCheckDatabase,
  getChatGraph,
  getMcpGraph,
  metricsRegistry = defaultMetricsRegistry,
  tokenBudget = defaultDailyTokenBudget,
}: BuildOptions = {}) {
  const app = Fastify({ logger: true });

  app.setErrorHandler(errorHandler);
  app.register(rateLimit, getRateLimitOptions());

  app.register(
    async (api) => {
      api.register(healthRoute, { checkDatabase });
      api.register(metricsRoute, { registry: metricsRegistry });
      api.register(chatRoute, { getGraph: getChatGraph, tokenBudget });
      if (getMcpGraph) {
        api.register(mcpHttpPlugin, { getGraph: getMcpGraph });
      }
    },
    { prefix: '/api' },
  );

  return app;
}
