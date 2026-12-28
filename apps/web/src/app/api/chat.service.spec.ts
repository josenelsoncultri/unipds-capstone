import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatService, type ChatStreamEvent } from './chat.service';

function createSseStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

describe('ChatService', () => {
  let service: ChatService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ChatService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('envia POST /api/chat e produz os eventos do grafo mesmo com chunks fragmentados', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        createSseStream([
          'data: {"node":"retrieve","documents":[{"source":"cvm","ticker":"PETR4",',
          '"period":"2024Q4","periodEnd":"2024-12-31","sourceUrl":"https://cvm.example.com","distance":0.1}]}\n\n',
          'data: {"node":"grade","sufficient":false,"missingAspects":["guidance"],"iterations":1}\n\n',
          'data: {"node":"webSearch"}\n\n',
          'data: {"node":"answer","answer":"Lucro líquido reportado."}\n\n',
        ]),
        {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
        },
      ),
    );

    const events: ChatStreamEvent[] = [];
    for await (const event of service.ask('Qual o lucro da PETR4?')) {
      events.push(event);
    }

    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/chat',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ question: 'Qual o lucro da PETR4?' }),
      }),
    );

    expect(events).toEqual([
      {
        node: 'retrieve',
        documents: [
          {
            source: 'cvm',
            ticker: 'PETR4',
            period: '2024Q4',
            periodEnd: '2024-12-31',
            sourceUrl: 'https://cvm.example.com',
            distance: 0.1,
          },
        ],
      },
      {
        node: 'grade',
        sufficient: false,
        missingAspects: ['guidance'],
        iterations: 1,
      },
      { node: 'webSearch' },
      { node: 'answer', answer: 'Lucro líquido reportado.' },
    ]);
  });

  it('lança exceção com a mensagem quando recebe evento error', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        createSseStream([
          'data: {"node":"retrieve","documents":[]}\n\n',
          'data: {"node":"error","message":"Falha simulada no LLM"}\n\n',
        ]),
        {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
        },
      ),
    );

    const received: ChatStreamEvent[] = [];
    const consume = async () => {
      for await (const event of service.ask('PETR4')) {
        received.push(event);
      }
    };

    await expect(consume()).rejects.toThrow('Falha simulada no LLM');
    expect(received).toEqual([{ node: 'retrieve', documents: [] }]);
  });

  it('lança exceção com detail quando a API retorna erro HTTP em problem+json', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          type: 'about:blank',
          title: 'Serviço indisponível',
          status: 503,
          detail: 'Grafo de pesquisa não configurado nesta instância da API.',
        }),
        {
          status: 503,
          headers: { 'Content-Type': 'application/problem+json' },
        },
      ),
    );

    const consume = async () => {
      for await (const event of service.ask('PETR4')) {
        void event;
      }
    };

    await expect(consume()).rejects.toThrow(
      'Grafo de pesquisa não configurado nesta instância da API.',
    );
  });
});
