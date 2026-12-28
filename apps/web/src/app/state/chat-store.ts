import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { ChatService } from '../api/chat.service';
import { GraphStore } from './graph-store';

export type ChatMessageRole = 'user' | 'assistant';
export type ChatMessageStatus = 'pending' | 'streaming' | 'done' | 'error';

export interface ChatMessage {
  id: string;
  role: ChatMessageRole;
  content: string;
  status: ChatMessageStatus;
}

export const STREAM_WORD_DELAY_MS = 70;
export const DEFAULT_ERROR_MESSAGE =
  'Não foi possível obter a resposta no momento. Tente novamente em instantes.';

/**
 * Divide o texto em tokens palavra a palavra preservando espaços e quebras de linha.
 */
export function tokenize(text: string): string[] {
  return text.match(/^\s+|\S+\s*/g) ?? [];
}

@Injectable({ providedIn: 'root' })
export class ChatStore {
  private readonly chatService = inject(ChatService);
  private readonly graphStore = inject(GraphStore);
  private readonly destroyRef = inject(DestroyRef);

  private readonly _messages = signal<ChatMessage[]>([]);
  private readonly _sending = signal(false);

  readonly messages = this._messages.asReadonly();
  readonly sending = this._sending.asReadonly();

  private nextId = 1;
  private timerId: ReturnType<typeof setTimeout> | null = null;
  private abortController: AbortController | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => this.clearPending());
  }

  async send(question: string): Promise<void> {
    const trimmed = question.trim();
    if (!trimmed) {
      return;
    }

    this.clearPending();

    const userMessage: ChatMessage = {
      id: this.createId(),
      role: 'user',
      content: trimmed,
      status: 'done',
    };

    const assistantId = this.createId();
    const assistantPlaceholder: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      status: 'pending',
    };

    this._messages.update((current) => [...current, userMessage, assistantPlaceholder]);
    this._sending.set(true);
    this.graphStore.start();

    const controller = new AbortController();
    this.abortController = controller;

    try {
      let receivedAnswer = false;

      for await (const event of this.chatService.ask(trimmed, controller.signal)) {
        if (controller.signal.aborted) {
          return;
        }

        this.graphStore.recordEvent(event);

        if (event.node === 'answer') {
          receivedAnswer = true;
          await this.revealWordByWord(assistantId, event.answer, controller.signal);
          if (!controller.signal.aborted) {
            this.updateMessage(assistantId, (msg) => ({ ...msg, status: 'done' }));
          }
        }
      }

      if (!receivedAnswer && !controller.signal.aborted) {
        this.updateMessage(assistantId, (msg) => ({ ...msg, status: 'done' }));
      }
    } catch {
      if (!controller.signal.aborted) {
        this.updateMessage(assistantId, (msg) => ({
          ...msg,
          content: DEFAULT_ERROR_MESSAGE,
          status: 'error',
        }));
      }
    } finally {
      if (this.abortController === controller) {
        this.abortController = null;
        this._sending.set(false);
      }
    }
  }

  private revealWordByWord(
    messageId: string,
    text: string,
    signal: AbortSignal,
  ): Promise<void> {
    const tokens = tokenize(text);
    if (tokens.length === 0) {
      return Promise.resolve();
    }

    this.updateMessage(messageId, (msg) => ({ ...msg, content: '', status: 'streaming' }));

    return new Promise<void>((resolve) => {
      let index = 0;

      const step = () => {
        this.timerId = null;

        if (signal.aborted) {
          resolve();
          return;
        }

        const token = tokens[index++];
        this.updateMessage(messageId, (msg) => ({
          ...msg,
          content: msg.content + token,
        }));

        if (index >= tokens.length) {
          resolve();
          return;
        }

        this.timerId = setTimeout(step, STREAM_WORD_DELAY_MS);
      };

      step();
    });
  }

  private clearPending(): void {
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }

    if (this.abortController !== null) {
      this.abortController.abort();
      this.abortController = null;
    }
  }

  private updateMessage(id: string, updater: (message: ChatMessage) => ChatMessage): void {
    this._messages.update((current) =>
      current.map((message) => (message.id === id ? updater(message) : message)),
    );
  }

  private createId(): string {
    return `msg-${this.nextId++}`;
  }
}
