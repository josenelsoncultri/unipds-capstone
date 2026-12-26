import { z } from 'zod';

/** Formato padrão de erro da API conforme RFC 7807 (`application/problem+json`). */
export const problemDetailsSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string(),
});

export type ProblemDetails = z.infer<typeof problemDetailsSchema>;
