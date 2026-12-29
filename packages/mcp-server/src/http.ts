import { getDefaultGraph, initLangfuse } from '@hero/agent';
import Fastify from 'fastify';
import { mcpHttpPlugin } from './http-plugin.js';

const langfuse = initLangfuse();
const port = Number(process.env.MCP_HTTP_PORT ?? 3100);
const app = Fastify({ logger: true });

app.addHook('onClose', async () => {
  await langfuse.shutdown();
});

app.register(mcpHttpPlugin, { getGraph: getDefaultGraph });

app.listen({ port, host: '0.0.0.0' }).catch((error) => {
  app.log.error(error);
  process.exit(1);
});
