import { describe, expect, it } from 'vitest';
import { LOCAL_CVM_SOURCE, parseAnswer } from './citation';

describe('parseAnswer', () => {
  it('retorna o corpo inteiro sem citações quando não há bloco Fontes:', () => {
    expect(parseAnswer('  Resposta simples sem fontes.  ')).toEqual({
      body: 'Resposta simples sem fontes.',
      citations: [],
    });
  });

  it('extrai citações CVM (formato com ·) e web (usando hostname da URL)', () => {
    const answerText = [
      'A receita líquida cresceu no período.',
      '',
      'Fontes:',
      '- PETR4 · 2024Q4 (data-base 2024-12-31) — https://dados.cvm.gov.br/petr4',
      '- Notícia do mercado — https://valor.globo.com/empresas/petr4',
    ].join('\n');

    expect(parseAnswer(answerText)).toEqual({
      body: 'A receita líquida cresceu no período.',
      citations: [
        {
          label: 'PETR4 · 2024Q4 (data-base 2024-12-31)',
          url: 'https://dados.cvm.gov.br/petr4',
          source: LOCAL_CVM_SOURCE,
          period: '2024Q4 (data-base 2024-12-31)',
        },
        {
          label: 'Notícia do mercado',
          url: 'https://valor.globo.com/empresas/petr4',
          source: 'valor.globo.com',
        },
      ],
    });
  });

  it('aceita também o formato emitido por formatSourcesBlock (— e data-base:)', () => {
    const answerText = [
      'Lucro líquido reportado.',
      '',
      'Fontes:',
      '- VALE3 — 2024Q4 (data-base: 2024-12-31) — https://dados.cvm.gov.br/vale3',
    ].join('\n');

    expect(parseAnswer(answerText)).toEqual({
      body: 'Lucro líquido reportado.',
      citations: [
        {
          label: 'VALE3 — 2024Q4 (data-base: 2024-12-31)',
          url: 'https://dados.cvm.gov.br/vale3',
          source: LOCAL_CVM_SOURCE,
          period: '2024Q4 (data-base: 2024-12-31)',
        },
      ],
    });
  });

  it('ignora o placeholder quando nenhuma fonte foi recuperada', () => {
    const answerText = 'Sem dados suficientes.\n\nFontes:\n(nenhuma fonte recuperada)';

    expect(parseAnswer(answerText)).toEqual({
      body: 'Sem dados suficientes.',
      citations: [],
    });
  });
});
