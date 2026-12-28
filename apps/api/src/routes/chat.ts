import type { FastifyPluginAsync } from 'fastify';
import { chatRequestSchema } from '@hero/contracts';
import { formatSseEvent, toChatEvent, toErrorEvent } from './chat-event.js';

export interface GraphLike {
  stream(input: {
    question: string;
  }): AsyncIterable<Record<string, unknown>> | Promise<AsyncIterable<Record<string, unknown>>>;
}

export interface ChatRouteOptions {
  graph?: GraphLike;
  getGraph?: () => GraphLike | Promise<GraphLike>;
}

const chatRoute: FastifyPluginAsync<ChatRouteOptions> = async (app, { graph, getGraph }) => {
  app.post('/chat', async (request, reply) => {
    const body = chatRequestSchema.parse(request.body);

    const activeGraph = graph ?? (getGraph ? await getGraph() : undefined);

    if (!activeGraph) {
      return reply.code(503).type('application/problem+json').send({
        type: 'about:blank',
        title: 'Serviço indisponível',
        status: 503,
        detail: 'Grafo de pesquisa não configurado nesta instância da API.',
      });
    }

    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });

    try {
      const stream = await activeGraph.stream({ question: body.question });

      for await (const chunk of stream) {
        for (const [nodeName, update] of Object.entries(chunk)) {
          const event = toChatEvent(nodeName, update);
          if (event) {
            reply.raw.write(formatSseEvent(event));
          }
        }
      }
    } catch (error) {
      request.log.error(error, 'Erro durante streaming do grafo em POST /api/chat');
      reply.raw.write(formatSseEvent(toErrorEvent(error)));
    } finally {
      reply.raw.end();
    }
  });
};

export default chatRoute;
