import { z } from 'zod';
import type { RetrievedDoc } from '../db/retrieve-similar.js';
import { gradePrompt } from '../prompts/grade.js';

export const gradeResultSchema = z.object({
  sufficient: z.boolean(),
  missingAspects: z.array(z.string()),
});

export type GradeResult = z.infer<typeof gradeResultSchema>;

export interface GradeLlm {
  withStructuredOutput(schema: typeof gradeResultSchema): {
    invoke(input: string): Promise<GradeResult>;
  };
}

export interface GradeState {
  question: string;
  documents: RetrievedDoc[];
}

export interface GradeNodeResult {
  sufficient: boolean;
  missingAspects: string[];
  iterations: number;
}

/**
 * Cria o nó `grade` do grafo: avalia com saída estruturada do LLM se os documentos recuperados
 * respondem à pergunta e incrementa o contador de iterações.
 */
export function makeGradeNode(llm: GradeLlm) {
  return async (state: GradeState): Promise<GradeNodeResult> => {
    const structured = llm.withStructuredOutput(gradeResultSchema);

    const raw = await structured.invoke(
      gradePrompt({ question: state.question, documents: state.documents }),
    );
    const result = gradeResultSchema.parse(raw);

    return {
      sufficient: result.sufficient,
      missingAspects: result.missingAspects,
      iterations: 1,
    };
  };
}
