import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import type { RetrievedDoc } from './db/retrieve-similar.js';
import type { EmbeddingsClient } from './embeddings/vertex.js';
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
});

export type ResearchStateType = typeof ResearchState.State;

export interface GraphDeps {
  embeddings: EmbeddingsClient;
  retrieveSimilar: RetrieveSimilarFn;
  gradeLlm: GradeLlm;
  searchProvider: SearchProvider;
  insertWebDocs: InsertWebDocsFn;
  topK?: number;
  webSearchOptions?: WebSearchOptions;
}

/**
 * Monta e compila o grafo de pesquisa com fallback web:
 * `START -> retrieve -> grade -> [sufficient ou iterations >= MAX_ITERATIONS] -> END`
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

  return new StateGraph(ResearchState)
    .addNode('retrieve', retrieve)
    .addNode('grade', grade)
    .addNode('webSearch', webSearch)
    .addEdge(START, 'retrieve')
    .addEdge('retrieve', 'grade')
    .addConditionalEdges('grade', (state) => {
      if (state.sufficient) return END;
      if (state.iterations >= MAX_ITERATIONS) return END;
      return 'webSearch';
    })
    .addEdge('webSearch', 'retrieve')
    .compile();
}
