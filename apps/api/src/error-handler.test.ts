import { CircuitOpenError } from '@hero/agent';
import { problemDetailsSchema } from '@hero/contracts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { build } from './app.js';

describe('errorHandler central (RFC 7807)', () => {
  it('mapeia ZodError para 400 application/problem+json', async () => {
    const app = build({ checkDatabase: async () => true });
    const schema = z.object({ nome: z.string().min(3, 'Nome muito curto') });

    app.get('/teste-zod', async () => {
      schema.parse({ nome: 'a' });
    });

    const response = await app.inject({ method: 'GET', url: '/teste-zod' });

    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    const body = problemDetailsSchema.parse(response.json());
    expect(body).toEqual({
      type: 'about:blank',
      title: 'Requisição inválida',
      status: 400,
      detail: 'Nome muito curto',
    });
  });

  it('mapeia CircuitOpenError para 503 application/problem+json', async () => {
    const app = build({ checkDatabase: async () => true });

    app.get('/teste-circuito', async () => {
      throw new CircuitOpenError('Circuito aberto: provedor indisponível.');
    });

    const response = await app.inject({ method: 'GET', url: '/teste-circuito' });

    expect(response.statusCode).toBe(503);
    expect(response.headers['content-type']).toContain('application/problem+json');
    const body = problemDetailsSchema.parse(response.json());
    expect(body).toEqual({
      type: 'about:blank',
      title: 'Serviço indisponível',
      status: 503,
      detail: 'Circuito aberto: provedor indisponível.',
    });
  });

  it('mapeia erros genéricos para 500 application/problem+json sem vazar detalhes internos', async () => {
    const app = build({ checkDatabase: async () => true });

    app.get('/teste-500', async () => {
      throw new Error('SELECT * FROM segredo -- senha=supersecreta');
    });

    const response = await app.inject({ method: 'GET', url: '/teste-500' });

    expect(response.statusCode).toBe(500);
    expect(response.headers['content-type']).toContain('application/problem+json');
    const raw = response.body;
    expect(raw).not.toContain('supersecreta');
    expect(raw).not.toContain('SELECT *');
    expect(raw).not.toContain('stack');
    const body = problemDetailsSchema.parse(response.json());
    expect(body).toEqual({
      type: 'about:blank',
      title: 'Erro interno do servidor',
      status: 500,
      detail: 'Ocorreu um erro inesperado ao processar a requisição.',
    });
  });
});
