import { createDailyTokenBudget } from '@hero/agent';
import { describe, expect, it, vi } from 'vitest';
import { build } from '../app.js';
import type { ChatEvent } from './chat-event.js';
import type { GraphLike } from './chat.js';

function parseSseEvents(payload: string): ChatEvent[] {
  return payload
    .split('\n\n')
    .map((block) => block.trim())
    .filter((block) => block.startsWith('data: '))
    .map((block) => JSON.parse(block.slice('data: '.length)) as ChatEvent);
}

describe('POST /api/chat', () => {
  it('rejeita requisição inválida com 400 e application/problem+json', async () => {
    const app = build({
      getChatGraph: () => ({
        async *stream() {},
      }),
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/chat',
      payload: { question: '   ' },
    });

    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toMatchObject({
      status: 400,
      title: 'Requisição inválida',
    });
  });

  it('transmite um evento SSE tipado por nó concluído com headers de streaming corretos', async () => {
    const fakeGraph: GraphLike = {
      async *stream({ question }) {
        yield {
          retrieve: {
            documents: [
              {
                source: 'cvm',
                ticker: 'PETR4',
                period: '2024Q4',
                periodEnd: '2024-12-31',
                sourceUrl: 'https://cvm.example.com/petr4',
                paragraph: 'Conteúdo longo que não deve ir inteiro no evento.',
                distance: 0.1,
              },
              {
                source: 'web',
                title: 'Notícia PETR4',
                sourceUrl: 'https://news.example.com/petr4',
                content: 'Texto longo da web.',
                distance: 0.2,
              },
            ],
          },
        };
        yield {
          grade: {
            sufficient: false,
            missingAspects: ['motivo da queda'],
            iterations: 1,
          },
        };
        yield { webSearch: {} };
        yield {
          answer: {
            answerText: `Resumo para: ${question}`,
          },
        };
      },
    };

    const app = build({ getChatGraph: () => fakeGraph });
    const response = await app.inject({
      method: 'POST',
      url: '/api/chat',
      payload: { question: 'Qual o lucro da PETR4?' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('text/event-stream');
    expect(response.headers['cache-control']).toBe('no-cache, no-transform');
    expect(response.headers['connection']).toBe('keep-alive');

    const events = parseSseEvents(response.body);
    expect(events).toEqual([
      {
        node: 'retrieve',
        documents: [
          {
            source: 'cvm',
            ticker: 'PETR4',
            period: '2024Q4',
            periodEnd: '2024-12-31',
            sourceUrl: 'https://cvm.example.com/petr4',
            distance: 0.1,
          },
          {
            source: 'web',
            title: 'Notícia PETR4',
            sourceUrl: 'https://news.example.com/petr4',
            distance: 0.2,
          },
        ],
      },
      {
        node: 'grade',
        sufficient: false,
        missingAspects: ['motivo da queda'],
        iterations: 1,
      },
      { node: 'webSearch' },
      { node: 'answer', answer: 'Resumo para: Qual o lucro da PETR4?' },
    ]);
  });

  it('emite evento SSE de erro e encerra a conexão quando o grafo falha no meio do stream', async () => {
    const failingGraph: GraphLike = {
      async *stream() {
        yield { retrieve: { documents: [] } };
        throw new Error('Falha simulada no LLM');
      },
    };

    const app = build({ getChatGraph: () => failingGraph });
    const response = await app.inject({
      method: 'POST',
      url: '/api/chat',
      payload: { question: 'PETR4 dividendos' },
    });

    expect(response.statusCode).toBe(200);
    const events = parseSseEvents(response.body);
    expect(events).toEqual([
      { node: 'retrieve', documents: [] },
      { node: 'error', message: 'Falha simulada no LLM' },
    ]);
  });

  it('passa o callback de métricas somado aos callbacks do Langfuse no call site de graph.stream()', async () => {
    let capturedCallbacks: unknown[] | undefined;

    const fakeGraph: GraphLike = {
      async *stream(_input, config) {
        capturedCallbacks = config?.callbacks;
        yield { answer: { answerText: 'ok' } };
      },
    };

    const app = build({ getChatGraph: () => fakeGraph });
    const response = await app.inject({
      method: 'POST',
      url: '/api/chat',
      payload: { question: 'Qual a receita da VALE3?' },
    });

    expect(response.statusCode).toBe(200);
    expect(capturedCallbacks).toBeDefined();
    expect(capturedCallbacks?.length).toBeGreaterThanOrEqual(1);
    expect(
      capturedCallbacks?.some(
        (handler) =>
          typeof handler === 'object' &&
          handler !== null &&
          'handleChatModelStart' in handler &&
          'handleLLMEnd' in handler,
      ),
    ).toBe(true);
  });

  it('rejeita com 429 application/problem+json antes de iniciar SSE quando o orçamento diário de tokens acabou', async () => {
    const budget = createDailyTokenBudget({ maxTokens: 100 });
    budget.record(100);

    const getChatGraph = vi.fn(() => ({
      async *stream() {
        yield { answer: { answerText: 'não deve executar' } };
      },
    }));

    const app = build({ getChatGraph, tokenBudget: budget });
    const response = await app.inject({
      method: 'POST',
      url: '/api/chat',
      payload: { question: 'Qual o lucro da PETR4?' },
    });

    expect(response.statusCode).toBe(429);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toMatchObject({
      status: 429,
      title: 'Orçamento diário de tokens excedido',
    });
    expect(getChatGraph).not.toHaveBeenCalled();
  });
});
