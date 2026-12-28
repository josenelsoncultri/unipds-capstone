import type { GraphRunnable } from '@hero/mcp-server';
import { describe, expect, it, vi } from 'vitest';
import { build } from '../app.js';
import type { GraphLike } from './chat.js';

type SharedGraph = GraphLike & GraphRunnable;

function parseMcpResponse(body: string): Record<string, unknown> {
  const trimmed = body.trim();
  if (trimmed.startsWith('{')) {
    return JSON.parse(trimmed) as Record<string, unknown>;
  }

  const dataLine = trimmed
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.startsWith('data: '));

  if (!dataLine) {
    throw new Error(`Resposta MCP inesperada: ${body}`);
  }

  return JSON.parse(dataLine.slice('data: '.length)) as Record<string, unknown>;
}

const MCP_HEADERS = {
  accept: 'application/json, text/event-stream',
  'content-type': 'application/json',
};

describe('/api/mcp (gateway Streamable HTTP)', () => {
  it('responde 405 em GET e DELETE /api/mcp', async () => {
    const app = build({ getMcpGraph: vi.fn() });

    const getRes = await app.inject({ method: 'GET', url: '/api/mcp' });
    expect(getRes.statusCode).toBe(405);
    expect(getRes.headers['allow']).toBe('POST');

    const deleteRes = await app.inject({ method: 'DELETE', url: '/api/mcp' });
    expect(deleteRes.statusCode).toBe(405);
    expect(deleteRes.headers['allow']).toBe('POST');
  });

  it('compartilha a mesma instância do grafo entre /api/chat e /api/mcp', async () => {
    let buildCount = 0;
    let instance: SharedGraph | undefined;
    const seenInstances: SharedGraph[] = [];

    const sharedGetGraph = () => {
      if (!instance) {
        buildCount += 1;
        const created: SharedGraph = {
          async invoke({ question }) {
            seenInstances.push(created);
            return { answerText: `MCP: ${question}` };
          },
          async *stream({ question }) {
            seenInstances.push(created);
            yield { answer: { answerText: `CHAT: ${question}` } };
          },
        };
        instance = created;
      }
      return instance;
    };

    const app = build({ getChatGraph: sharedGetGraph, getMcpGraph: sharedGetGraph });

    // Nenhuma instância construída antes da primeira requisição.
    expect(buildCount).toBe(0);

    const chatRes = await app.inject({
      method: 'POST',
      url: '/api/chat',
      payload: { question: 'PETR4 receita' },
    });
    expect(chatRes.statusCode).toBe(200);
    expect(chatRes.body).toContain('CHAT: PETR4 receita');

    const mcpRes = await app.inject({
      method: 'POST',
      url: '/api/mcp',
      headers: MCP_HEADERS,
      payload: {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'perguntar',
          arguments: { pergunta: 'VALE3 receita' },
        },
      },
    });
    expect(mcpRes.statusCode).toBe(200);
    expect(mcpRes.headers['mcp-session-id']).toBeUndefined();

    const payload = parseMcpResponse(mcpRes.body) as {
      result: { content: Array<{ type: string; text: string }> };
    };
    expect(payload.result.content).toEqual([{ type: 'text', text: 'MCP: VALE3 receita' }]);

    expect(buildCount).toBe(1);
    expect(seenInstances).toHaveLength(2);
    expect(seenInstances[0]).toBe(seenInstances[1]);
  });
});
