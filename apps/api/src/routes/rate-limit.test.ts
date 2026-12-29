import { afterEach, describe, expect, it, vi } from 'vitest';
import { build, getRateLimitOptions } from '../app.js';

describe('rate limiting (@fastify/rate-limit)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('calcula opções em runtime a partir de RATE_LIMIT_MAX e RATE_LIMIT_WINDOW', () => {
    expect(getRateLimitOptions({})).toMatchObject({
      global: true,
      max: 30,
      timeWindow: '1 minute',
    });

    expect(
      getRateLimitOptions({ RATE_LIMIT_MAX: '5', RATE_LIMIT_WINDOW: '10 seconds' }),
    ).toMatchObject({
      global: true,
      max: 5,
      timeWindow: '10 seconds',
    });

    expect(getRateLimitOptions({ RATE_LIMIT_MAX: '2', RATE_LIMIT_WINDOW: '60000' })).toMatchObject({
      global: true,
      max: 2,
      timeWindow: 60000,
    });
  });

  it('retorna 429 ao ultrapassar RATE_LIMIT_MAX ajustado em runtime, sem limitar /health e /metrics', async () => {
    vi.stubEnv('RATE_LIMIT_MAX', '2');
    vi.stubEnv('RATE_LIMIT_WINDOW', '1 minute');

    const app = build({
      checkDatabase: async () => true,
      getChatGraph: () => ({
        async *stream() {
          yield { answer: { answerText: 'ok' } };
        },
      }),
    });

    const first = await app.inject({
      method: 'POST',
      url: '/api/chat',
      payload: { question: 'PETR4 1' },
    });
    const second = await app.inject({
      method: 'POST',
      url: '/api/chat',
      payload: { question: 'PETR4 2' },
    });
    const third = await app.inject({
      method: 'POST',
      url: '/api/chat',
      payload: { question: 'PETR4 3' },
    });

    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect(third.statusCode).toBe(429);
    expect(third.headers['content-type']).toContain('application/problem+json');
    expect(third.json()).toMatchObject({
      status: 429,
      title: 'Limite de requisições excedido',
    });

    // /api/health e /api/metrics permanecem livres mesmo após atingir o limite global
    for (let i = 0; i < 4; i++) {
      const health = await app.inject({ method: 'GET', url: '/api/health' });
      const metrics = await app.inject({ method: 'GET', url: '/api/metrics' });
      expect(health.statusCode).toBe(200);
      expect(metrics.statusCode).toBe(200);
    }
  });
});
