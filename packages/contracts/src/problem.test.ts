import { describe, expect, it } from 'vitest';
import { problemDetailsSchema } from './problem.js';

describe('problemDetailsSchema', () => {
  it('aceita um objeto RFC 7807 válido', () => {
    const payload = {
      type: 'about:blank',
      title: 'Requisição inválida',
      status: 400,
      detail: 'A pergunta não pode ser vazia.',
    };

    expect(problemDetailsSchema.parse(payload)).toEqual(payload);
  });

  it('rejeita quando status não é inteiro ou campos obrigatórios faltam', () => {
    expect(
      problemDetailsSchema.safeParse({
        type: 'about:blank',
        title: 'Erro',
        status: 400.5,
        detail: 'Detalhe',
      }).success,
    ).toBe(false);

    expect(
      problemDetailsSchema.safeParse({
        title: 'Erro',
        status: 500,
      }).success,
    ).toBe(false);
  });
});
