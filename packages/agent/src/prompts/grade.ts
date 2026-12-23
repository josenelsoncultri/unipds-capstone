import type { RetrievedDoc } from '../db/retrieve-similar.js';

export interface GradePromptInput {
  question: string;
  documents: RetrievedDoc[];
}

function formatDocuments(documents: RetrievedDoc[]): string {
  if (documents.length === 0) {
    return '(nenhum documento recuperado)';
  }

  return documents
    .map((doc, index) => {
      if (doc.source === 'web') {
        return `[${index + 1}] [WEB] ${doc.title} (${doc.sourceUrl})\n${doc.content}`;
      }
      return `[${index + 1}] ${doc.ticker} (${doc.companyName} | ${doc.setor}) — Período: ${doc.period} (encerrado em ${doc.periodEnd})\n${doc.paragraph}`;
    })
    .join('\n\n');
}

/**
 * Monta o prompt do nó `grade` para classificar se os documentos recuperados bastam para responder à pergunta.
 */
export function gradePrompt({ question, documents }: GradePromptInput): string {
  const formattedDocs = formatDocuments(documents);

  return [
    'Você é um avaliador rigoroso de suficiência de contexto para pesquisa financeira.',
    '',
    'Natureza do contexto recuperado:',
    '- O banco local contém APENAS indicadores financeiros numéricos por empresa e trimestre (receita líquida, lucro bruto, lucro líquido, ativo total, patrimônio líquido e caixa operacional).',
    '- Não há explicações qualitativas, notícias, fatos relevantes, guidance, comentários da administração ou projeções de preço.',
    '',
    'Regras de classificação:',
    '1. Perguntas qualitativas — como o motivo ou causa por trás de um número, notícias, fatos relevantes, guidance, recomendações ou previsão de preço — devem ser SEMPRE classificadas como `sufficient: false`, mesmo que haja documentos da empresa e do período certos.',
    '2. Se não houver documentos recuperados ou se faltarem a empresa ou o período pedidos na pergunta, classifique como `sufficient: false`.',
    '3. Classifique como `sufficient: true` (com `missingAspects: []`) somente quando os documentos recuperados trouxerem os números exatos necessários para responder integralmente à pergunta.',
    '4. Quando `sufficient` for `false`, liste em `missingAspects` de forma objetiva o que falta para responder (ex.: "motivo da queda do lucro", "notícia ou fato relevante recente", "guidance da administração").',
    '',
    `Pergunta do usuário: ${question}`,
    '',
    'Documentos recuperados:',
    formattedDocs,
  ].join('\n');
}
