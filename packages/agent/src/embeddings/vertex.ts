import { GoogleAuth } from 'google-auth-library';
import { isDemoMode } from '../demo.js';

export interface EmbeddingsClient {
  embedDocuments(texts: string[]): Promise<number[][]>;
}

export const DEFAULT_EMBEDDING_DIMENSIONS = 768;

export interface VertexEmbeddingsOptions {
  model?: string;
  location?: string;
  projectId?: string;
  outputDimensionality?: number;
}

interface PredictResponse {
  predictions?: Array<{
    embeddings?: {
      values?: number[];
    };
  }>;
}

function resolveEmbeddingLocation(location?: string): string {
  return (
    location?.trim() ||
    process.env.GOOGLE_CLOUD_EMBEDDING_LOCATION?.trim() ||
    process.env.GOOGLE_CLOUD_LOCATION?.trim() ||
    'global'
  );
}

/**
 * Cria o cliente real de embeddings da Vertex AI enviando o lote completo em uma única chamada `:predict`.
 * Isolado em função própria para que o modo DEMO possa substituí-lo por um fake sem chamadas de rede.
 */
export function createVertexEmbeddings(options: VertexEmbeddingsOptions = {}): EmbeddingsClient {
  const model = options.model ?? process.env.MODEL_EMBEDDING ?? process.env.EMBEDDING_MODEL;
  if (!model) {
    throw new Error('MODEL_EMBEDDING não definida.');
  }
  const location = resolveEmbeddingLocation(options.location);
  const configuredProject =
    options.projectId ?? process.env.GOOGLE_CLOUD_PROJECT ?? process.env.GCLOUD_PROJECT;
  const outputDimensionality = options.outputDimensionality ?? DEFAULT_EMBEDDING_DIMENSIONS;

  const auth = new GoogleAuth({
    scopes: ['https://www.googleapis.com/auth/cloud-platform'],
  });

  return {
    async embedDocuments(texts: string[]): Promise<number[][]> {
      if (texts.length === 0) return [];

      const projectId = configuredProject ?? (await auth.getProjectId());
      const client = await auth.getClient();
      const { token } = await client.getAccessToken();
      if (!token) {
        throw new Error('Não foi possível obter access token do Google Auth.');
      }

      const host =
        location === 'global'
          ? 'aiplatform.googleapis.com'
          : `${location}-aiplatform.googleapis.com`;
      const url = `https://${host}/v1/projects/${projectId}/locations/${location}/publishers/google/models/${model}:predict`;

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          instances: texts.map((content) => ({ content })),
          parameters: { outputDimensionality },
        }),
      });

      if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`Vertex AI embeddings falhou (${response.status}): ${errorBody}`);
      }

      const data = (await response.json()) as PredictResponse;
      const predictions = data.predictions ?? [];

      return predictions.map((prediction, index) => {
        const values = prediction.embeddings?.values;
        if (!values) {
          throw new Error(`Resposta da Vertex AI sem vetor de embedding no índice ${index}.`);
        }
        return values;
      });
    },
  };
}

/**
 * Cria o cliente real de embeddings em lote da Vertex AI (usado pelo seed real).
 * Nunca retorna vetores fake e nunca deve ser usado em modo DEMO.
 */
export function criarEmbeddingsReal(options: VertexEmbeddingsOptions = {}): EmbeddingsClient {
  return createVertexEmbeddings(options);
}

/**
 * Cria o cliente de embeddings respeitando o modo DEMO:
 * quando `DEMO=true`, devolve vetores de zeros sem exigir variáveis de ambiente ou chamadas de rede.
 */
export function criarEmbeddings(options: VertexEmbeddingsOptions = {}): EmbeddingsClient {
  if (isDemoMode()) {
    const dimensions = options.outputDimensionality ?? DEFAULT_EMBEDDING_DIMENSIONS;
    return {
      async embedDocuments(texts: string[]): Promise<number[][]> {
        return texts.map(() => new Array<number>(dimensions).fill(0));
      },
    };
  }

  return criarEmbeddingsReal(options);
}
