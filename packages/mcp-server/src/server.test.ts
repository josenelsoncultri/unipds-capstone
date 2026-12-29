import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it, vi } from 'vitest';
import { GENERIC_ERROR_MESSAGE, TOOL_NAME, createMcpServer, type GetGraph } from './server.js';

async function connectTestClient(getGraph: GetGraph) {
  const server = createMcpServer(getGraph);
  const client = new Client({ name: 'test-client', version: '0.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  return {
    server,
    client,
    async close() {
      await Promise.all([client.close(), server.close()]);
    },
  };
}

describe('MCP server (perguntar)', () => {
  it('expõe apenas a tool perguntar com domínio e guardrail na descrição', async () => {
    const getGraph = vi.fn<GetGraph>();
    const { client, close } = await connectTestClient(getGraph);

    try {
      const { tools } = await client.listTools();

      expect(tools).toHaveLength(1);
      const [tool] = tools;
      expect(tool?.name).toBe(TOOL_NAME);
      expect(tool?.description).toMatch(/20 empresas da B3/i);
      expect(tool?.description).toMatch(/CVM/i);
      expect(tool?.description).toMatch(/nunca recomenda/i);
      // Inicializar e listar tools nunca deve construir o grafo real.
      expect(getGraph).not.toHaveBeenCalled();
    } finally {
      await close();
    }
  });

  it('executa o grafo só na chamada da tool e devolve a resposta citada', async () => {
    const invoke = vi.fn(async ({ question }: { question: string }) => ({
      answerText: `Resposta factual para: ${question}\n\nFontes:\n- PETR4 — 2025 (data-base: 2025-12-31) — https://dados.cvm.gov.br`,
    }));
    const getGraph = vi.fn<GetGraph>(() => ({ invoke }));

    const { client, close } = await connectTestClient(getGraph);

    try {
      expect(getGraph).not.toHaveBeenCalled();

      const result = await client.callTool({
        name: TOOL_NAME,
        arguments: { pergunta: 'Qual foi a receita líquida da PETR4 em 2025?' },
      });

      expect(getGraph).toHaveBeenCalledTimes(1);
      expect(invoke).toHaveBeenCalledWith(
        {
          question: 'Qual foi a receita líquida da PETR4 em 2025?',
        },
        {
          callbacks: expect.arrayContaining([
            expect.objectContaining({
              handleChatModelStart: expect.any(Function),
              handleLLMEnd: expect.any(Function),
              handleLLMError: expect.any(Function),
            }),
          ]),
        },
      );
      expect(result.isError).toBeFalsy();
      expect(result.content).toEqual([
        {
          type: 'text',
          text: 'Resposta factual para: Qual foi a receita líquida da PETR4 em 2025?\n\nFontes:\n- PETR4 — 2025 (data-base: 2025-12-31) — https://dados.cvm.gov.br',
        },
      ]);
    } finally {
      await close();
    }
  });

  it('retorna isError: true com mensagem genérica quando graph.invoke falha', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const sensitiveError = new Error('password=super-secret ECONNREFUSED 10.0.0.5:5432');
    const getGraph = vi.fn<GetGraph>(() => ({
      invoke: vi.fn(async () => {
        throw sensitiveError;
      }),
    }));

    const { client, close } = await connectTestClient(getGraph);

    try {
      const result = await client.callTool({
        name: TOOL_NAME,
        arguments: { pergunta: 'Como foi o lucro da VALE3?' },
      });

      expect(result.isError).toBe(true);
      expect(result.content).toEqual([{ type: 'text', text: GENERIC_ERROR_MESSAGE }]);
      expect(JSON.stringify(result)).not.toContain('super-secret');
      expect(JSON.stringify(result)).not.toContain('ECONNREFUSED');
      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
    } finally {
      await close();
      consoleErrorSpy.mockRestore();
    }
  });

  it('retorna isError: true com mensagem genérica quando getGraph falha', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const getGraph = vi.fn<GetGraph>(() => {
      throw new Error('DATABASE_URL não definida.');
    });

    const { client, close } = await connectTestClient(getGraph);

    try {
      const result = await client.callTool({
        name: TOOL_NAME,
        arguments: { pergunta: 'Qual o patrimônio líquido de ITUB4?' },
      });

      expect(result.isError).toBe(true);
      expect(result.content).toEqual([{ type: 'text', text: GENERIC_ERROR_MESSAGE }]);
      expect(JSON.stringify(result)).not.toContain('DATABASE_URL');
    } finally {
      await close();
      consoleErrorSpy.mockRestore();
    }
  });
});
