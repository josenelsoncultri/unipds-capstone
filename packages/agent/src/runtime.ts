import { ChatVertexAI } from '@langchain/google-vertexai';
import { createDb } from './db/client.js';
import { retrieveSimilar } from './db/retrieve-similar.js';
import { createVertexEmbeddings } from './embeddings/vertex.js';
import { buildGraph, type ResearchGraph } from './graph.js';
import type { AnswerLlm } from './nodes/answer.js';
import type { GradeLlm, GradeResult } from './nodes/grade.js';
import { makeInsertWebDocs } from './nodes/web-search.js';
import { criarSearchProvider } from './search/index.js';

export interface VertexChatOptions {
  model?: string;
  location?: string;
  temperature?: number;
}

function resolveLocation(location?: string): string {
  return location ?? process.env.GOOGLE_CLOUD_LOCATION ?? 'global';
}

function requireModelEnv(name: 'MODEL_GRADE' | 'MODEL_ANSWER'): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} não definida.`);
  }
  return value;
}

/**
 * Cria o cliente Vertex AI do nó `grade` (classificação estruturada barata e determinística).
 */
export function createGradeLlm(options: VertexChatOptions = {}): GradeLlm {
  const model = options.model ?? requireModelEnv('MODEL_GRADE');
  const llm = new ChatVertexAI({
    model,
    location: resolveLocation(options.location),
    temperature: options.temperature ?? 0,
  });

  return {
    withStructuredOutput(schema) {
      const structured = llm.withStructuredOutput(schema);
      return {
        async invoke(input: string): Promise<GradeResult> {
          return (await structured.invoke(input)) as GradeResult;
        },
      };
    },
  };
}

/**
 * Cria o cliente Vertex AI do nó `answer` (geração final com citação e guardrail).
 */
export function createAnswerLlm(options: VertexChatOptions = {}): AnswerLlm {
  const model = options.model ?? requireModelEnv('MODEL_ANSWER');
  return new ChatVertexAI({
    model,
    location: resolveLocation(options.location),
    temperature: options.temperature ?? 0,
  });
}

/**
 * Constrói uma nova instância do grafo real conectada a Postgres (pgvector), Vertex AI e busca web.
 */
export function createDefaultGraph(): ResearchGraph {
  const { db } = createDb();
  const embeddings = createVertexEmbeddings();
  const gradeLlm = createGradeLlm();
  const answerLlm = createAnswerLlm();
  const searchProvider = criarSearchProvider();

  return buildGraph({
    embeddings,
    retrieveSimilar: (embedding, topK) => retrieveSimilar(db, embedding, topK),
    gradeLlm,
    searchProvider,
    insertWebDocs: makeInsertWebDocs(db),
    answerLlm,
  });
}

let cachedGraph: ResearchGraph | undefined;

/**
 * Retorna o grafo real memoizado por processo.
 * A construção (Postgres + Vertex AI + search provider) acontece apenas na primeira chamada,
 * nunca durante o import ou inicialização do processo.
 */
export function getDefaultGraph(): ResearchGraph {
  cachedGraph ??= createDefaultGraph();
  return cachedGraph;
}

/**
 * Limpa o cache do grafo memoizado (útil em testes).
 */
export function resetDefaultGraph(): void {
  cachedGraph = undefined;
}
