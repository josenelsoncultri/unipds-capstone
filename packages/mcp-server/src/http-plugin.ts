import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { createMcpServer, type GetGraph } from './server.js';

export const DEFAULT_MCP_PATH = '/mcp';

export interface McpHttpPluginOptions {
  /**
   * Fábrica do grafo injetada sob demanda na execução da tool `perguntar`.
   * Em `apps/api`, deve apontar para a mesma instância memoizada usada por `/api/chat`.
   */
  getGraph: GetGraph;
  /** Caminho relativo ao prefixo onde o plugin for registrado (padrão: `/mcp`). */
  path?: string;
}

const methodNotAllowed = async (_request: FastifyRequest, reply: FastifyReply) => {
  return reply
    .code(405)
    .header('Allow', 'POST')
    .send({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Method not allowed.',
      },
      id: null,
    });
};

/**
 * Plugin Fastify reutilizável para expor a tool `perguntar` via MCP Streamable HTTP em modo stateless.
 *
 * - Não mantém sessão em memória entre chamadas (`sessionIdGenerator: undefined`).
 * - `GET` e `DELETE` respondem `405 Method Not Allowed`.
 * - Pode ser registrado tanto no servidor HTTP standalone quanto sob `/api` em `apps/api`.
 */
export const mcpHttpPlugin: FastifyPluginAsync<McpHttpPluginOptions> = async (
  app,
  { getGraph, path = DEFAULT_MCP_PATH },
) => {
  app.post(path, async (request, reply) => {
    const server = createMcpServer(getGraph);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    let closed = false;
    const closeResources = () => {
      if (closed) return;
      closed = true;
      void transport.close();
      void server.close();
    };

    reply.raw.on('close', closeResources);
    reply.hijack();

    try {
      await server.connect(transport);
      await transport.handleRequest(request.raw, reply.raw, request.body);
    } catch (error) {
      request.log.error(error, '[mcp-server] Erro ao processar requisição Streamable HTTP');

      if (!reply.raw.headersSent) {
        reply.raw.writeHead(500, { 'Content-Type': 'application/json' });
        reply.raw.end(
          JSON.stringify({
            jsonrpc: '2.0',
            error: {
              code: -32603,
              message: 'Internal server error',
            },
            id: null,
          }),
        );
      } else if (!reply.raw.writableEnded) {
        reply.raw.end();
      }
    }
  });

  app.get(path, methodNotAllowed);
  app.delete(path, methodNotAllowed);
};
