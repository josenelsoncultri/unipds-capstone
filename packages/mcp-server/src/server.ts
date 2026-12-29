import {
  criarLangfuseCallbacks,
  criarMetricsCallback,
  type LangfuseCallbackHandler,
  type MetricsCallbackHandler,
} from '@hero/agent';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

export type GraphCallbackHandler = LangfuseCallbackHandler | MetricsCallbackHandler;

export interface GraphRunnable {
  invoke(
    input: { question: string },
    config?: { callbacks?: GraphCallbackHandler[] },
  ): Promise<{ answerText: string }>;
}

export type GetGraph = () => GraphRunnable | Promise<GraphRunnable>;

export const SERVER_NAME = 'ai-researcher';
export const SERVER_VERSION = '0.0.0';

export const TOOL_NAME = 'perguntar';

export const TOOL_DESCRIPTION =
  'Consulta o agente de pesquisa sobre 20 empresas da B3 com base em dados financeiros oficiais da CVM ' +
  '(receita líquida, lucro, ativo total, patrimônio líquido e caixa operacional), complementando com ' +
  'busca na web quando o corpus local for insuficiente. ' +
  'Use para perguntas factuais e comparativas sobre essas 20 empresas da B3 e seus demonstrativos da CVM. ' +
  'Retorna resposta objetiva em português já com fontes citadas. ' +
  'Caráter exclusivamente informativo: nunca recomenda comprar, vender, manter ou investir em qualquer ativo.';

export const GENERIC_ERROR_MESSAGE =
  'Não foi possível processar a pergunta no momento. Tente novamente em instantes.';

/**
 * Cria o servidor MCP com a única tool `perguntar`.
 * Recebe `getGraph` por injeção de dependência para permitir testes com fake sem Postgres nem Vertex AI.
 * Nunca invoca `getGraph` na criação do servidor — apenas quando a tool é chamada.
 */
export function createMcpServer(getGraph: GetGraph): McpServer {
  const server = new McpServer({
    name: SERVER_NAME,
    version: SERVER_VERSION,
  });

  server.registerTool(
    TOOL_NAME,
    {
      description: TOOL_DESCRIPTION,
      inputSchema: {
        pergunta: z
          .string()
          .trim()
          .min(1)
          .describe('Pergunta em português sobre as 20 empresas da B3 e seus dados na CVM.'),
      },
    },
    async ({ pergunta }) => {
      try {
        const graph = await getGraph();
        const callbacks: GraphCallbackHandler[] = [
          ...criarLangfuseCallbacks({ tags: ['mcp', 'perguntar'] }),
          criarMetricsCallback(),
        ];
        const result = await graph.invoke({ question: pergunta }, { callbacks });

        return {
          content: [{ type: 'text' as const, text: result.answerText }],
        };
      } catch (error) {
        console.error('[mcp-server] Erro ao executar a tool perguntar:', error);

        return {
          isError: true,
          content: [{ type: 'text' as const, text: GENERIC_ERROR_MESSAGE }],
        };
      }
    },
  );

  return server;
}
