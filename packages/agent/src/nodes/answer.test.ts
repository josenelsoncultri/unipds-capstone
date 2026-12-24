import { describe, expect, it, vi } from 'vitest';
import { GUARDRAIL_MESSAGE, formatResposta } from '../answer/format-resposta.js';
import type { RetrievedDoc } from '../db/retrieve-similar.js';
import { answerPrompt } from '../prompts/answer.js';
import { makeAnswerNode, type AnswerLlm } from './answer.js';

const cvmDoc: RetrievedDoc = {
  source: 'cvm',
  id: 1,
  ticker: 'PETR4',
  companyName: 'Petrobras',
  setor: 'Petróleo e Gás',
  period: '2024Q4',
  periodEnd: '2024-12-31',
  receitaLiquida: 120000,
  lucroBruto: 60000,
  lucroLiquido: 25000,
  ativoTotal: 900000,
  patrimonioLiquido: 400000,
  caixaOperacional: 45000,
  sourceUrl: 'https://cvm.example.com/petr4-2024q4',
  fetchedAt: new Date('2025-01-01T00:00:00Z'),
  paragraph: 'PETR4 2024Q4: lucro líquido 25000.',
  distance: 0.1,
};

const webDoc: RetrievedDoc = {
  source: 'web',
  id: 10,
  query: 'PETR4 dividendos',
  title: 'Petrobras anuncia dividendos extraordinários',
  content: 'Conselho aprovou distribuição adicional.',
  sourceUrl: 'https://news.example.com/petr4-dividendos',
  fetchedAt: new Date('2025-01-02T00:00:00Z'),
  expiresAt: new Date('2025-01-09T00:00:00Z'),
  distance: 0.15,
};

const duplicateWebDoc: RetrievedDoc = {
  ...webDoc,
  id: 11,
  content: 'Segundo chunk da mesma matéria.',
  distance: 0.2,
};

describe('makeAnswerNode', () => {
  it('retorna resposta normal com bloco de fontes deduplicado por sourceUrl', async () => {
    const llm: AnswerLlm = {
      invoke: vi.fn(async () => ({
        content: 'No 4T24, a Petrobras reportou lucro líquido de 25000.',
      })),
    };

    const answer = makeAnswerNode(llm);
    const result = await answer({
      question: 'Qual foi o lucro da PETR4 no 4T24?',
      documents: [cvmDoc, webDoc, duplicateWebDoc],
      sufficient: true,
    });

    expect(llm.invoke).toHaveBeenCalledTimes(1);
    expect(result.answerText).toContain('No 4T24, a Petrobras reportou lucro líquido de 25000.');
    expect(result.answerText).toContain('Fontes:');
    expect(result.answerText).toContain(
      '- PETR4 — 2024Q4 (data-base: 2024-12-31) — https://cvm.example.com/petr4-2024q4',
    );
    expect(result.answerText).toContain(
      '- Petrobras anuncia dividendos extraordinários — https://news.example.com/petr4-dividendos',
    );
    expect(result.answerText.match(/https:\/\/news\.example\.com\/petr4-dividendos/g)).toHaveLength(
      1,
    );
  });

  it('substitui resposta inteira pelo aviso fixo de guardrail quando LLM tenta recomendar e mantém as citações', async () => {
    const llm: AnswerLlm = {
      invoke: vi.fn(async () => 'Com base nos dados, recomendo fortemente que você compre PETR4.'),
    };

    const answer = makeAnswerNode(llm);
    const result = await answer({
      question: 'Devo comprar PETR4?',
      documents: [cvmDoc, webDoc],
      sufficient: true,
    });

    expect(result.answerText).toContain(GUARDRAIL_MESSAGE);
    expect(result.answerText).not.toContain('recomendo');
    expect(result.answerText).toContain(
      '- PETR4 — 2024Q4 (data-base: 2024-12-31) — https://cvm.example.com/petr4-2024q4',
    );
    expect(result.answerText).toContain(
      '- Petrobras anuncia dividendos extraordinários — https://news.example.com/petr4-dividendos',
    );
  });
});

describe('formatResposta', () => {
  it('filtra verbos recomendatórios em primeira pessoa e construções como "vale a pena comprar"', () => {
    const samples = [
      'Eu sugiro aumentar posição em PETR4.',
      'Aconselho vender antes do balanço.',
      'No momento, vale a pena comprar essas ações.',
    ];

    for (const sample of samples) {
      const formatted = formatResposta(sample, [cvmDoc]);
      expect(formatted).toContain(GUARDRAIL_MESSAGE);
      expect(formatted).not.toContain(sample);
      expect(formatted).toContain('PETR4 — 2024Q4 (data-base: 2024-12-31)');
    }
  });
});

describe('answerPrompt', () => {
  it('instrui a nunca recomendar, usar apenas o contexto recuperado e avisar quando incompleto', () => {
    const prompt = answerPrompt({
      question: 'Vale a pena comprar PETR4 hoje?',
      documents: [cvmDoc],
      sufficient: false,
    });

    expect(prompt).toMatch(/NUNCA recomende decisão de investimento/i);
    expect(prompt).toMatch(/mesmo que a pergunta peça diretamente/i);
    expect(prompt).toMatch(/APENAS com base no contexto recuperado/i);
    expect(prompt).toMatch(/Não invente números/i);
    expect(prompt).toMatch(/INCOMPLETO/i);
    expect(prompt).toContain('Vale a pena comprar PETR4 hoje?');
  });
});
