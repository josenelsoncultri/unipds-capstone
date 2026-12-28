import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatService, type ChatStreamEvent } from '../api/chat.service';
import {
  ChatStore,
  DEFAULT_ERROR_MESSAGE,
  STREAM_WORD_DELAY_MS,
  tokenize,
} from './chat-store';

async function* mockEvents(events: ChatStreamEvent[]): AsyncGenerator<ChatStreamEvent> {
  for (const event of events) {
    yield event;
  }
}

describe('tokenize', () => {
  it('divide texto em palavras preservando espaços e quebras de linha', () => {
    expect(tokenize('Lucro líquido\nde PETR4')).toEqual(['Lucro ', 'líquido\n', 'de ', 'PETR4']);
    expect(tokenize('')).toEqual([]);
  });
});

describe('ChatStore', () => {
  let askMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    askMock = vi.fn();

    TestBed.configureTestingModule({
      providers: [{ provide: ChatService, useValue: { ask: askMock } }],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('adiciona mensagem do usuário, placeholder e revela a resposta palavra por palavra a cada 70ms', async () => {
    askMock.mockReturnValue(mockEvents([{ node: 'answer', answer: 'Lucro de PETR4' }]));
    const store = TestBed.inject(ChatStore);

    const sendPromise = store.send('Qual o lucro?');

    // Mensagem do usuário e placeholder já criados antes do fim do stream.
    expect(store.messages()).toHaveLength(2);
    expect(store.messages()[0]).toMatchObject({ role: 'user', content: 'Qual o lucro?' });
    expect(store.messages()[1]).toMatchObject({ role: 'assistant' });

    await vi.waitFor(() => expect(store.messages()[1].content).toBe('Lucro '));
    expect(store.messages()[1].status).toBe('streaming');

    await vi.advanceTimersByTimeAsync(STREAM_WORD_DELAY_MS);
    expect(store.messages()[1].content).toBe('Lucro de ');

    await vi.advanceTimersByTimeAsync(STREAM_WORD_DELAY_MS);
    await sendPromise;

    expect(store.messages()[1]).toMatchObject({
      role: 'assistant',
      content: 'Lucro de PETR4',
      status: 'done',
    });
    expect(store.sending()).toBe(false);
  });

  it('exibe mensagem de erro fixa sem streaming quando ChatService.ask falha', async () => {
    askMock.mockImplementation(async function* () {
      yield { node: 'retrieve', documents: [] } satisfies ChatStreamEvent;
      throw new Error('Falha interna');
    });

    const store = TestBed.inject(ChatStore);
    await store.send('Pergunta com erro');

    expect(store.messages()[1]).toMatchObject({
      role: 'assistant',
      content: DEFAULT_ERROR_MESSAGE,
      status: 'error',
    });
    expect(store.sending()).toBe(false);
  });

  it('limpa timer pendente ao destruir o store', async () => {
    askMock.mockReturnValue(mockEvents([{ node: 'answer', answer: 'Um dois três quatro' }]));
    const store = TestBed.inject(ChatStore);

    void store.send('Teste destroy');
    await vi.waitFor(() => expect(store.messages()[1].content).toBe('Um '));

    TestBed.resetTestingModule();
    await vi.advanceTimersByTimeAsync(STREAM_WORD_DELAY_MS * 5);

    expect(store.messages()[1].content).toBe('Um ');
  });
});
