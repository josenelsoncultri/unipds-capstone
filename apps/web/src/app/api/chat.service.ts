import { Injectable } from '@angular/core';
import type { ChatRequest } from '@hero/contracts';

export type DocumentSummary =
  | {
      source: 'cvm';
      ticker: string;
      period: string;
      periodEnd: string;
      sourceUrl: string;
      distance: number;
    }
  | {
      source: 'web';
      title: string;
      sourceUrl: string;
      distance: number;
    };

export type ChatEvent =
  | { node: 'retrieve'; documents: DocumentSummary[] }
  | {
      node: 'grade';
      sufficient: boolean;
      missingAspects: string[];
      iterations: number;
    }
  | { node: 'webSearch' }
  | { node: 'answer'; answer: string }
  | { node: 'error'; message: string };

export type ChatStreamEvent = Exclude<ChatEvent, { node: 'error' }>;

const FRAME_SEPARATOR = /\r?\n\r?\n/;

function parseSseBlock(block: string): ChatEvent | null {
  const dataLines = block
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice('data:'.length).trimStart());

  if (dataLines.length === 0) {
    return null;
  }

  return JSON.parse(dataLines.join('\n')) as ChatEvent;
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: unknown; title?: unknown };
    if (typeof body.detail === 'string' && body.detail.trim()) {
      return body.detail;
    }
    if (typeof body.title === 'string' && body.title.trim()) {
      return body.title;
    }
  } catch {
    // Corpo não é JSON; cai na mensagem genérica com o status HTTP.
  }

  return `Falha ao consultar /api/chat (HTTP ${response.status}).`;
}

@Injectable({ providedIn: 'root' })
export class ChatService {
  async *ask(question: string, signal?: AbortSignal): AsyncGenerator<ChatStreamEvent, void, void> {
    const payload: ChatRequest = { question };
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify(payload),
      signal,
    });

    if (!response.ok) {
      throw new Error(await readErrorMessage(response));
    }

    if (!response.body) {
      throw new Error('Resposta de /api/chat sem corpo de streaming.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();

        if (done) {
          buffer += decoder.decode();
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split(FRAME_SEPARATOR);
        buffer = blocks.pop() ?? '';

        for (const block of blocks) {
          const event = parseSseBlock(block);
          if (!event) continue;

          if (event.node === 'error') {
            throw new Error(event.message);
          }

          yield event;
        }
      }

      const trailing = parseSseBlock(buffer);
      if (trailing) {
        if (trailing.node === 'error') {
          throw new Error(trailing.message);
        }
        yield trailing;
      }
    } finally {
      reader.releaseLock();
    }
  }
}
