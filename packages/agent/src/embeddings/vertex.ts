import { GoogleAuth } from 'google-auth-library';

export interface EmbeddingsClient {
  embedDocuments(texts: string[]): Promise<number[][]>;
}

export interface VertexEmbeddingsOptions {
  model?: string;
  location?: string;
  projectId?: string;
}

interface PredictResponse {
  predictions?: Array<{
    embeddings?: {
      values?: number[];
    };
  }>;
}

/**
 * Cria o cliente real de embeddings da Vertex AI enviando o lote completo em uma única chamada `:predict`.
 * Isolado em função própria para que o modo DEMO possa substituí-lo por um fake sem chamadas de rede.
 */
export function createVertexEmbeddings(options: VertexEmbeddingsOptions = {}): EmbeddingsClient {
  const model = options.model ?? process.env.EMBEDDING_MODEL ?? 'text-embedding-004';
  const location = options.location ?? process.env.GOOGLE_CLOUD_LOCATION ?? 'us-central1';
  const configuredProject =
    options.projectId ?? process.env.GOOGLE_CLOUD_PROJECT ?? process.env.GCLOUD_PROJECT;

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

      const url = `https://${location}-aiplatform.googleapis.com/v1/projects/${projectId}/locations/${location}/publishers/google/models/${model}:predict`;

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          instances: texts.map((content) => ({ content })),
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
