import { describe, expect, it } from 'vitest';
import { build } from '../app.js';
import type { MetricsRegistryLike } from './metrics.js';

describe('GET /api/metrics', () => {
  it('expõe o conteúdo e content-type do registry injetado sem depender de prom-client', async () => {
    const fakeRegistry: MetricsRegistryLike = {
      contentType: 'text/plain; version=0.0.4; charset=utf-8',
      async metrics() {
        return '# TYPE fake_counter counter\nfake_counter 42\n';
      },
    };

    const app = build({ metricsRegistry: fakeRegistry });
    const response = await app.inject({ method: 'GET', url: '/api/metrics' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('text/plain; version=0.0.4; charset=utf-8');
    expect(response.body).toBe('# TYPE fake_counter counter\nfake_counter 42\n');
  });

  it('usa o Registry padrão exportado por @hero/agent com as métricas de LLM', async () => {
    const app = build();
    const response = await app.inject({ method: 'GET', url: '/api/metrics' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('text/plain');
    expect(response.body).toContain('llm_tokens_total');
    expect(response.body).toContain('llm_cost_usd_total');
  });
});
