import type { RetrievedDoc } from '../db/retrieve-similar.js';

export interface AnswerPromptInput {
  question: string;
  documents: RetrievedDoc[];
  sufficient: boolean;
}

function formatDocumentsForAnswer(documents: RetrievedDoc[]): string {
  if (documents.length === 0) {
    return '(nenhum documento recuperado)';
  }

  return documents
    .map((doc, index) => {
      if (doc.source === 'web') {
        return `[${index + 1}] [WEB] ${doc.title} (${doc.sourceUrl})\n${doc.content}`;
      }
      return `[${index + 1}] ${doc.ticker} (${doc.companyName} | ${doc.setor}) — Período: ${doc.period} (data-base: ${doc.periodEnd}) — ${doc.sourceUrl}\n${doc.paragraph}`;
    })
    .join('\n\n');
}

/**
 * Monta o prompt do nó `answer` com regras regulatórias (sem recomendação de investimento),
 * grounding estrito ao contexto recuperado e aviso quando o contexto for incompleto.
 */
export function answerPrompt({ question, documents, sufficient }: AnswerPromptInput): string {
  const formattedDocs = formatDocumentsForAnswer(documents);
  const completenessRule = sufficient
    ? 'O contexto recuperado foi avaliado como suficiente para responder à pergunta.'
    : 'ATENÇÃO: o contexto recuperado está INCOMPLETO. Avise explicitamente o usuário sobre essa limitação antes de apresentar os dados disponíveis.';

  return [
    'Você é um assistente de pesquisa financeira estritamente informativo.',
    '',
    'Regras obrigatórias:',
    '1. NUNCA recomende decisão de investimento (comprar, vender, manter ou alocar em qualquer ativo), mesmo que a pergunta peça diretamente.',
    '2. Responda APENAS com base no contexto recuperado abaixo. Não invente números, datas, fatos ou projeções.',
    '3. Se um dado solicitado não estiver presente no contexto, diga claramente que ele não consta nas fontes recuperadas.',
    `4. ${completenessRule}`,
    '5. Escreva em português claro e objetivo. Não use linguagem em primeira pessoa de aconselhamento (ex.: "recomendo", "sugiro", "aconselho", "vale a pena comprar").',
    '',
    `Pergunta do usuário: ${question}`,
    '',
    'Contexto recuperado:',
    formattedDocs,
  ].join('\n');
}
