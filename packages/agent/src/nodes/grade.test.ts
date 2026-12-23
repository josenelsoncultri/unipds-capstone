import { describe, expect, it, vi } from 'vitest';
import type { RetrievedDoc } from '../db/retrieve-similar.js';
import { gradePrompt } from '../prompts/grade.js';
import { makeGradeNode, type GradeLlm, type GradeResult } from './grade.js';

const sampleDoc: RetrievedDoc = {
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
  sourceUrl: 'https://example.com/petr4',
  fetchedAt: new Date('2025-01-01T00:00:00Z'),
  paragraph: 'PETR4 2024Q4: receita líquida 120000, lucro líquido 25000.',
  distance: 0.1,
};

function createFakeLlm(response: GradeResult) {
  const invoke = vi.fn(async () => response);
  const withStructuredOutput = vi.fn(() => ({ invoke }));

  return {
    llm: { withStructuredOutput } as GradeLlm,
    spies: { withStructuredOutput, invoke },
  };
}

describe('makeGradeNode', () => {
  it('classifica contexto suficiente e incrementa iterations em 1', async () => {
    const { llm, spies } = createFakeLlm({
      sufficient: true,
      missingAspects: [],
    });

    const grade = makeGradeNode(llm);
    const result = await grade({
      question: 'Qual foi o lucro líquido da PETR4 no 4T24?',
      documents: [sampleDoc],
    });

    expect(spies.withStructuredOutput).toHaveBeenCalledTimes(1);
    expect(spies.invoke).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      sufficient: true,
      missingAspects: [],
      iterations: 1,
    });
  });

  it('classifica contexto insuficiente com missingAspects e incrementa iterations em 1', async () => {
    const { llm } = createFakeLlm({
      sufficient: false,
      missingAspects: ['motivo da variação do lucro', 'fato relevante recente'],
    });

    const grade = makeGradeNode(llm);
    const result = await grade({
      question: 'Por que o lucro da PETR4 caiu no 4T24?',
      documents: [sampleDoc],
    });

    expect(result).toEqual({
      sufficient: false,
      missingAspects: ['motivo da variação do lucro', 'fato relevante recente'],
      iterations: 1,
    });
  });

  it('rejeita saída do LLM que não respeita o schema zod', async () => {
    const invoke = vi.fn(async () => ({ sufficient: 'sim' }) as unknown as GradeResult);
    const llm: GradeLlm = {
      withStructuredOutput: vi.fn(() => ({ invoke })),
    };

    const grade = makeGradeNode(llm);

    await expect(
      grade({ question: 'Qual a receita da PETR4?', documents: [sampleDoc] }),
    ).rejects.toThrow();
  });
});

describe('gradePrompt', () => {
  it('inclui regras para perguntas qualitativas, pergunta e documentos formatados', () => {
    const prompt = gradePrompt({
      question: 'Qual o guidance da PETR4 para 2025?',
      documents: [sampleDoc],
    });

    expect(prompt).toContain('Qual o guidance da PETR4 para 2025?');
    expect(prompt).toContain('PETR4 (Petrobras | Petróleo e Gás)');
    expect(prompt).toContain('guidance');
    expect(prompt).toContain('fato relevante');
    expect(prompt).toContain('previsão de preço');
  });

  it('indica quando nenhum documento foi recuperado', () => {
    const prompt = gradePrompt({
      question: 'Qual a receita da MGLU3?',
      documents: [],
    });

    expect(prompt).toContain('(nenhum documento recuperado)');
  });
});
