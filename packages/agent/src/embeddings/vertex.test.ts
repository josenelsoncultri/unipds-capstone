import { afterEach, describe, expect, it, vi } from 'vitest';

const getAccessTokenMock = vi.fn(async () => ({ token: 'fake-token' }));
const getClientMock = vi.fn(async () => ({ getAccessToken: getAccessTokenMock }));
const getProjectIdMock = vi.fn(async () => 'auto-project');

vi.mock('google-auth-library', () => ({
  GoogleAuth: vi.fn(function () {
    return {
      getClient: getClientMock,
      getProjectId: getProjectIdMock,
    };
  }),
}));

describe('createVertexEmbeddings (resolução de região)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  function stubFetchOk() {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        predictions: [{ embeddings: { values: [0.1, 0.2] } }],
      }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('usa GOOGLE_CLOUD_EMBEDDING_LOCATION com prioridade sobre GOOGLE_CLOUD_LOCATION', async () => {
    vi.stubEnv('GOOGLE_CLOUD_PROJECT', 'meu-projeto');
    vi.stubEnv('GOOGLE_CLOUD_LOCATION', 'global');
    vi.stubEnv('GOOGLE_CLOUD_EMBEDDING_LOCATION', 'us-central1');
    vi.stubEnv('MODEL_EMBEDDING', 'gemini-embedding-001');
    const fetchMock = stubFetchOk();

    const { createVertexEmbeddings } = await import('./vertex.js');
    const client = createVertexEmbeddings();
    await client.embedDocuments(['oi']);

    expect(fetchMock).toHaveBeenCalledWith(
      'https://us-central1-aiplatform.googleapis.com/v1/projects/meu-projeto/locations/us-central1/publishers/google/models/gemini-embedding-001:predict',
      expect.any(Object),
    );
  });

  it('usa GOOGLE_CLOUD_LOCATION como fallback quando GOOGLE_CLOUD_EMBEDDING_LOCATION não está definida ou está vazia', async () => {
    vi.stubEnv('GOOGLE_CLOUD_PROJECT', 'meu-projeto');
    vi.stubEnv('GOOGLE_CLOUD_LOCATION', 'southamerica-east1');
    vi.stubEnv('GOOGLE_CLOUD_EMBEDDING_LOCATION', '   ');
    vi.stubEnv('MODEL_EMBEDDING', 'gemini-embedding-001');
    const fetchMock = stubFetchOk();

    const { createVertexEmbeddings } = await import('./vertex.js');
    const client = createVertexEmbeddings();
    await client.embedDocuments(['oi']);

    expect(fetchMock).toHaveBeenCalledWith(
      'https://southamerica-east1-aiplatform.googleapis.com/v1/projects/meu-projeto/locations/southamerica-east1/publishers/google/models/gemini-embedding-001:predict',
      expect.any(Object),
    );
  });

  it('usa global como padrão quando nenhuma região está definida', async () => {
    vi.stubEnv('GOOGLE_CLOUD_PROJECT', 'meu-projeto');
    vi.stubEnv('GOOGLE_CLOUD_LOCATION', '');
    vi.stubEnv('GOOGLE_CLOUD_EMBEDDING_LOCATION', '');
    vi.stubEnv('MODEL_EMBEDDING', 'gemini-embedding-001');
    const fetchMock = stubFetchOk();

    const { createVertexEmbeddings } = await import('./vertex.js');
    const client = createVertexEmbeddings();
    await client.embedDocuments(['oi']);

    expect(fetchMock).toHaveBeenCalledWith(
      'https://aiplatform.googleapis.com/v1/projects/meu-projeto/locations/global/publishers/google/models/gemini-embedding-001:predict',
      expect.any(Object),
    );
  });

  it('dá prioridade a options.location sobre GOOGLE_CLOUD_EMBEDDING_LOCATION', async () => {
    vi.stubEnv('GOOGLE_CLOUD_PROJECT', 'meu-projeto');
    vi.stubEnv('GOOGLE_CLOUD_LOCATION', 'global');
    vi.stubEnv('GOOGLE_CLOUD_EMBEDDING_LOCATION', 'us-central1');
    vi.stubEnv('MODEL_EMBEDDING', 'gemini-embedding-001');
    const fetchMock = stubFetchOk();

    const { createVertexEmbeddings } = await import('./vertex.js');
    const client = createVertexEmbeddings({ location: 'global' });
    await client.embedDocuments(['oi']);

    expect(fetchMock).toHaveBeenCalledWith(
      'https://aiplatform.googleapis.com/v1/projects/meu-projeto/locations/global/publishers/google/models/gemini-embedding-001:predict',
      expect.any(Object),
    );
  });
});
