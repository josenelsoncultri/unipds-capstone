import { DEFAULT_TOP_K, type RetrievedDoc } from '../db/retrieve-similar.js';
import type { EmbeddingsClient } from '../embeddings/vertex.js';

export type RetrieveSimilarFn = (embedding: number[], topK: number) => Promise<RetrievedDoc[]>;

export interface RetrieveState {
  question: string;
}

export interface RetrieveResult {
  documents: RetrievedDoc[];
}

/**
 * Cria o nó `retrieve` do grafo: gera o embedding da pergunta e busca os `topK` documentos
 * mais próximos via função injetada, sem depender de clientes globais.
 */
export function makeRetrieveNode(
  embeddings: EmbeddingsClient,
  retrieveSimilar: RetrieveSimilarFn,
  topK = DEFAULT_TOP_K,
) {
  return async (state: RetrieveState): Promise<RetrieveResult> => {
    const question = state.question.trim();
    if (!question) {
      return { documents: [] };
    }

    const [embedding] = await embeddings.embedDocuments([question]);
    if (!embedding || embedding.length === 0) {
      throw new Error('Não foi possível gerar embedding para a pergunta.');
    }

    const documents = await retrieveSimilar(embedding, topK);
    return { documents };
  };
}
