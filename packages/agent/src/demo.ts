import type { RetrievedCvmDoc, RetrievedDoc } from './db/retrieve-similar.js';
import type { AnswerLlm } from './nodes/answer.js';
import type { GradeLlm, GradeResult } from './nodes/grade.js';

/**
 * Indica se o processo está executando em modo demonstração (`DEMO=true`), sem chamadas pagas ou banco.
 */
export function isDemoMode(): boolean {
  return process.env.DEMO?.trim().toLowerCase() === 'true';
}

/**
 * Documento real da Vale S.A. congelado a partir de `packages/corpus/data/documentos/VALE.json`.
 * Observação: o corpus atual contém 4T25, 1T26, 2T26 e 3T26 (não há entrada 3T25);
 * utiliza-se o 3T26 (terceiro trimestre mais recente, que referencia a variação frente ao 3T25).
 */
export const DEMO_VALE_DOC: RetrievedCvmDoc = Object.freeze({
  id: 0,
  source: 'cvm' as const,
  ticker: 'VALE',
  companyName: 'Vale S.A.',
  setor: 'Extração Mineral',
  period: '3T26',
  periodEnd: '2026-09-30',
  receitaLiquida: 54_462_000_000,
  lucroBruto: 13_664_000_000,
  lucroLiquido: 6_536_000_000,
  ativoTotal: 458_197_000_000,
  patrimonioLiquido: 199_718_000_000,
  caixaOperacional: 12_981_000_000,
  sourceUrl: 'https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/ITR/DADOS/itr_cia_aberta_2026.zip',
  fetchedAt: new Date('2026-12-21T12:30:57.181Z'),
  paragraph:
    'No 3T26, a Vale S.A. reportou receita líquida de R$ 54,5 bilhões, queda de 3,9% frente ao 3T25 e alta de 2,7% frente ao 2T26. O lucro líquido foi de R$ 6,5 bilhões, com margem líquida de 12,0%. O caixa gerado nas operações somou R$ 13,0 bilhões.',
  distance: 0,
});

export const DEMO_ANSWER_TEXT =
  '[Modo demonstração] No 3T26, a Vale S.A. (VALE) reportou receita líquida de R$ 54,5 bilhões (queda de 3,9% frente ao 3T25 e alta de 2,7% frente ao 2T26), lucro líquido de R$ 6,5 bilhões (margem líquida de 12,0%) e caixa gerado nas operações de R$ 13,0 bilhões. Esta resposta é uma fixture local para demonstração e não constitui recomendação de investimento.';

/**
 * Busca de similaridade fake para modo DEMO: sempre retorna o mesmo documento real congelado da Vale.
 */
export function criarBuscarDemo(): (embedding: number[], topK?: number) => Promise<RetrievedDoc[]> {
  return async (_embedding: number[], topK = 1): Promise<RetrievedDoc[]> => {
    if (topK <= 0) {
      return [];
    }
    return [DEMO_VALE_DOC];
  };
}

/**
 * LLM fake do nó `grade` para modo DEMO: sempre considera o contexto suficiente.
 */
export function criarGradeLlmDemo(): GradeLlm {
  return {
    withStructuredOutput() {
      return {
        async invoke(_input: string): Promise<GradeResult> {
          return {
            sufficient: true,
            missingAspects: [],
          };
        },
      };
    },
  };
}

/**
 * LLM fake do nó `answer` para modo DEMO: sempre retorna uma resposta fixa baseada na fixture da Vale.
 */
export function criarAnswerLlmDemo(): AnswerLlm {
  return {
    async invoke(_input: string): Promise<string> {
      return DEMO_ANSWER_TEXT;
    },
  };
}
