import { mcpHttpPlugin, type GetGraph as GetMcpGraph } from '@hero/mcp-server';
import Fastify from 'fastify';
import { checkDatabase as defaultCheckDatabase } from './db.js';
import { errorHandler } from './error-handler.js';
import chatRoute, { type GetGraph as GetChatGraph } from './routes/chat.js';
import healthRoute from './routes/health.js';

export interface BuildOptions {
  checkDatabase?: () => Promise<boolean>;
  getChatGraph?: GetChatGraph;
  getMcpGraph?: GetMcpGraph;
}

export function build({
  checkDatabase = defaultCheckDatabase,
  getChatGraph,
  getMcpGraph,
}: BuildOptions = {}) {
  const app = Fastify({ logger: true });

  app.setErrorHandler(errorHandler);

  app.register(
    async (api) => {
      api.register(healthRoute, { checkDatabase });
      api.register(chatRoute, { getGraph: getChatGraph });
      if (getMcpGraph) {
        api.register(mcpHttpPlugin, { getGraph: getMcpGraph });
      }
    },
    { prefix: '/api' },
  );

  return app;
}
