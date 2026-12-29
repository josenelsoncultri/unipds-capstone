import {
  criarLangfuseCallbacks,
  criarMetricsCallback,
  dailyTokenBudget as defaultDailyTokenBudget,
  type DailyTokenBudget,
  type LangfuseCallbackHandler,
  type MetricsCallbackHandler,
} from '@hero/agent';
import { chatRequestSchema } from '@hero/contracts';
import type { FastifyPluginAsync } from 'fastify';
import { formatSseEvent, toChatEvent, toErrorEvent } from './chat-event.js';

export type GraphCallbackHandler = LangfuseCallbackHandler | MetricsCallbackHandler;

export type TokenBudgetLike = Pick<DailyTokenBudget, 'hasBudget' | 'record'>;

export interface GraphLike {
  stream(
    input: { question: string },
    config?: { callbacks?: GraphCallbackHandler[] },
  ): AsyncIterable<Record<string, unknown>> | Promise<AsyncIterable<Record<string, unknown>>>;
}

export type GetGraph = () => GraphLike | Promise<GraphLike>;

export interface ChatRouteOptions {
  getGraph?: GetGraph;
  tokenBudget?: TokenBudgetLike;
}

const chatRoute: FastifyPluginAsync<ChatRouteOptions> = async (
  app,
  { getGraph, tokenBudget = defaultDailyTokenBudget },
) => {
  app.post('/chat', async (request, reply) => {
    const body = chatRequestSchema.parse(request.body);

    if (!tokenBudget.hasBudget()) {
      return reply.code(429).type('application/problem+json').send({
        type: 'about:blank',
        title: 'Orçamento diário de tokens excedido',
        status: 429,
        detail: 'O limite diário de tokens foi atingido. Tente novamente após a virada do dia UTC.',
      });
    }

    if (!getGraph) {
      return reply.code(503).type('application/problem+json').send({
        type: 'about:blank',
        title: 'Serviço indisponível',
        status: 503,
        detail: 'Grafo de pesquisa não configurado nesta instância da API.',
      });
    }

    const activeGraph = await getGraph();

    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });

    try {
      const callbacks: GraphCallbackHandler[] = [
        ...criarLangfuseCallbacks({ tags: ['api', 'chat'] }),
        criarMetricsCallback({ budget: tokenBudget }),
      ];
      const stream = await activeGraph.stream({ question: body.question }, { callbacks });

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
