import { formatResposta } from '../answer/format-resposta.js';
import type { RetrievedDoc } from '../db/retrieve-similar.js';
import { answerPrompt } from '../prompts/answer.js';

export type AnswerLlmOutput = string | { content: unknown };

export interface AnswerLlm {
  invoke(input: string): Promise<AnswerLlmOutput>;
}

export interface AnswerState {
  question: string;
  documents: RetrievedDoc[];
  sufficient: boolean;
}

export interface AnswerNodeResult {
  answerText: string;
}

function extractText(output: AnswerLlmOutput): string {
  if (typeof output === 'string') {
    return output;
  }
  if (typeof output.content === 'string') {
    return output.content;
  }
  return '';
}

/**
 * Cria o nó `answer` do grafo: gera a resposta a partir do contexto recuperado, aplica o filtro
 * determinístico de guardrail e anexa as fontes deduplicadas por URL.
 */
export function makeAnswerNode(llm: AnswerLlm) {
  return async (state: AnswerState): Promise<AnswerNodeResult> => {
    const prompt = answerPrompt({
      question: state.question,
      documents: state.documents,
      sufficient: state.sufficient,
    });

    const output = await llm.invoke(prompt);
    const rawAnswer = extractText(output);

    return {
      answerText: formatResposta(rawAnswer, state.documents),
    };
  };
}
