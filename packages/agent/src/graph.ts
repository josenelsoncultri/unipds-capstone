import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import type { RetrievedDoc } from './db/retrieve-similar.js';
import type { EmbeddingsClient } from './embeddings/vertex.js';
import { makeAnswerNode, type AnswerLlm } from './nodes/answer.js';
import { makeGradeNode, type GradeLlm } from './nodes/grade.js';
import { makeRetrieveNode, type RetrieveSimilarFn } from './nodes/retrieve.js';
import {
  makeWebSearchNode,
  type InsertWebDocsFn,
  type WebSearchOptions,
} from './nodes/web-search.js';
import type { SearchProvider } from './search/types.js';

export const MAX_ITERATIONS = 2;

export const ResearchState = Annotation.Root({
  question: Annotation<string>,
  documents: Annotation<RetrievedDoc[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  sufficient: Annotation<boolean>({
    reducer: (_prev, next) => next,
    default: () => false,
  }),
  missingAspects: Annotation<string[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  iterations: Annotation<number>({
    reducer: (prev, next) => prev + next,
    default: () => 0,
  }),
  // Não pode se chamar "answer" — colide com o nome do nó (LangGraph não permite nó e canal de
  // estado com o mesmo nome).
  answerText: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => '',
  }),
});

export type ResearchStateType = typeof ResearchState.State;

export interface GraphDeps {
  embeddings: EmbeddingsClient;
  retrieveSimilar: RetrieveSimilarFn;
  gradeLlm: GradeLlm;
  searchProvider: SearchProvider;
  insertWebDocs: InsertWebDocsFn;
  answerLlm: AnswerLlm;
  topK?: number;
  webSearchOptions?: WebSearchOptions;
}

function nextNode(state: ResearchStateType): 'webSearch' | 'answer' {
  if (state.sufficient) return 'answer';
  if (state.iterations >= MAX_ITERATIONS) return 'answer';
  return 'webSearch';
}

/**
 * Monta e compila o grafo de pesquisa com fallback web:
 * `START -> retrieve -> grade -> [sufficient ou iterations >= MAX_ITERATIONS] -> answer -> END`
 * `                           -> [insuficiente] -> webSearch -> retrieve`
 */
export function buildGraph(deps: GraphDeps) {
  const retrieve = makeRetrieveNode(deps.embeddings, deps.retrieveSimilar, deps.topK);
  const grade = makeGradeNode(deps.gradeLlm);
  const webSearch = makeWebSearchNode(
    deps.searchProvider,
    deps.embeddings,
    deps.insertWebDocs,
    deps.webSearchOptions,
  );
  const answer = makeAnswerNode(deps.answerLlm);

  return new StateGraph(ResearchState)
    .addNode('retrieve', retrieve)
    .addNode('grade', grade)
    .addNode('webSearch', webSearch)
    .addNode('answer', answer)
    .addEdge(START, 'retrieve')
    .addEdge('retrieve', 'grade')
    .addConditionalEdges('grade', nextNode)
    .addEdge('webSearch', 'retrieve')
    .addEdge('answer', END)
    .compile();
}

export type ResearchGraph = ReturnType<typeof buildGraph>;
