import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { mcpHttpPlugin } from './http-plugin.js';
import { TOOL_NAME, type GetGraph } from './server.js';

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

describe('mcpHttpPlugin (Streamable HTTP stateless)', () => {
  it('responde 405 Method Not Allowed em GET e DELETE /mcp', async () => {
    const getGraph = vi.fn<GetGraph>();
    const app = Fastify();
    await app.register(mcpHttpPlugin, { getGraph });

    const getRes = await app.inject({ method: 'GET', url: '/mcp' });
    expect(getRes.statusCode).toBe(405);
    expect(getRes.headers['allow']).toBe('POST');
    expect(getRes.json()).toMatchObject({
      jsonrpc: '2.0',
      error: { code: -32000 },
      id: null,
    });

    const deleteRes = await app.inject({ method: 'DELETE', url: '/mcp' });
    expect(deleteRes.statusCode).toBe(405);
    expect(deleteRes.headers['allow']).toBe('POST');
    expect(deleteRes.json()).toMatchObject({
      jsonrpc: '2.0',
      error: { code: -32000 },
      id: null,
    });

    expect(getGraph).not.toHaveBeenCalled();
  });

  it('lista apenas a tool perguntar sem sessão e sem chamar getGraph', async () => {
    const getGraph = vi.fn<GetGraph>();
    const app = Fastify();
    await app.register(mcpHttpPlugin, { getGraph });

    const response = await app.inject({
      method: 'POST',
      url: '/mcp',
      headers: MCP_HEADERS,
      payload: {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/list',
        params: {},
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['mcp-session-id']).toBeUndefined();

    const payload = parseMcpResponse(response.body) as {
      result: { tools: Array<{ name: string; description: string }> };
    };
    expect(payload.result.tools).toHaveLength(1);
    expect(payload.result.tools[0]?.name).toBe(TOOL_NAME);
    expect(getGraph).not.toHaveBeenCalled();
  });

  it('executa a tool perguntar em modo stateless em chamadas independentes', async () => {
    const invoke = vi.fn(async ({ question }: { question: string }) => ({
      answerText: `Resposta para: ${question}`,
    }));
    const getGraph = vi.fn<GetGraph>(() => ({ invoke }));

    const app = Fastify();
    await app.register(mcpHttpPlugin, { getGraph });

    for (const [index, pergunta] of [
      'Qual foi a receita líquida da VALE3?',
      'Qual foi o lucro da PETR4?',
    ].entries()) {
      const response = await app.inject({
        method: 'POST',
        url: '/mcp',
        headers: MCP_HEADERS,
        payload: {
          jsonrpc: '2.0',
          id: index + 1,
          method: 'tools/call',
          params: {
            name: TOOL_NAME,
            arguments: { pergunta },
          },
        },
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers['mcp-session-id']).toBeUndefined();

      const payload = parseMcpResponse(response.body) as {
        result: { content: Array<{ type: string; text: string }>; isError?: boolean };
      };
      expect(payload.result.isError).toBeFalsy();
      expect(payload.result.content).toEqual([
        { type: 'text', text: `Resposta para: ${pergunta}` },
      ]);
    }

    expect(getGraph).toHaveBeenCalledTimes(2);
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it('permite importar a superfície pública do pacote sem efeitos colaterais', async () => {
    const mod = await import('./index.js');

    expect(typeof mod.mcpHttpPlugin).toBe('function');
    expect(typeof mod.createMcpServer).toBe('function');
    expect(mod.TOOL_NAME).toBe(TOOL_NAME);
  });
});
