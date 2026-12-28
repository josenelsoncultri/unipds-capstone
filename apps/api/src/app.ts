import { getDefaultGraph } from '@hero/agent';
import { mcpHttpPlugin, type GetGraph, type GraphRunnable } from '@hero/mcp-server';
import Fastify from 'fastify';
import { checkDatabase as defaultCheckDatabase } from './db.js';
import { errorHandler } from './error-handler.js';
import chatRoute, { type GraphLike } from './routes/chat.js';
import healthRoute from './routes/health.js';

export type SharedGraph = GraphLike & GraphRunnable;

export interface BuildOptions {
  checkDatabase?: () => Promise<boolean>;
  graph?: GraphLike | SharedGraph;
  getGraph?: () => SharedGraph | Promise<SharedGraph>;
}

function isGraphRunnable(graph: GraphLike | SharedGraph): graph is SharedGraph {
  return typeof (graph as Partial<GraphRunnable>).invoke === 'function';
}

export function build({
  checkDatabase = defaultCheckDatabase,
  graph,
  getGraph,
}: BuildOptions = {}) {
  const app = Fastify({ logger: true });

  app.setErrorHandler(errorHandler);

  // Compartilha uma única fábrica/instância do grafo entre /api/chat e /api/mcp
  // para evitar dois SearchProviders com dois circuit breakers independentes.
  const sharedGetGraph: (() => SharedGraph | Promise<SharedGraph>) | undefined =
    getGraph ?? (graph ? undefined : getDefaultGraph);

  const mcpGetGraph: GetGraph = () => {
    if (sharedGetGraph) {
      return sharedGetGraph();
    }
    if (graph && isGraphRunnable(graph)) {
      return graph;
    }
    throw new Error('Grafo compartilhado não suporta invoke() para o endpoint MCP.');
  };

  app.register(
    async (api) => {
      api.register(healthRoute, { checkDatabase });
      api.register(chatRoute, { graph, getGraph: sharedGetGraph });
      api.register(mcpHttpPlugin, { getGraph: mcpGetGraph });
    },
    { prefix: '/api' },
  );

  return app;
}
