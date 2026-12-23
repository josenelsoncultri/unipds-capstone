import { z } from 'zod';

export const chatRequestSchema = z.object({
  question: z.string().trim().min(1, 'A pergunta não pode ser vazia.'),
});

export type ChatRequest = z.infer<typeof chatRequestSchema>;
