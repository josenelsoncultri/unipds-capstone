import { getDefaultGraph, initLangfuse } from '@hero/agent';
import { build } from './app.js';

const langfuse = initLangfuse();

// Passa a mesma função memoizada para /api/chat e /api/mcp para evitar
// Postgres, Vertex AI e circuit breaker duplicados.
const app = build({
  getChatGraph: getDefaultGraph,
  getMcpGraph: getDefaultGraph,
});

app.addHook('onClose', async () => {
  await langfuse.shutdown();
});

app.listen({ port: Number(process.env.PORT ?? 3000), host: '0.0.0.0' }).catch((error) => {
  app.log.error(error);
  process.exit(1);
});
