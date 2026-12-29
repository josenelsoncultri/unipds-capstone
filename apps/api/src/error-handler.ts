import { CircuitOpenError } from '@hero/agent';
import type { ProblemDetails } from '@hero/contracts';
import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';

const PROBLEM_JSON = 'application/problem+json';

function sendProblem(reply: FastifyReply, problem: ProblemDetails) {
  return reply.code(problem.status).type(PROBLEM_JSON).send(problem);
}

/**
 * Error handler central da API.
 * Mapeia erros conhecidos para RFC 7807 (`application/problem+json`) e oculta detalhes internos
 * em erros não previstos (500).
 */
export function errorHandler(
  error: FastifyError | Error,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  if (error instanceof ZodError) {
    return sendProblem(reply, {
      type: 'about:blank',
      title: 'Requisição inválida',
      status: 400,
      detail: error.issues.map((issue) => issue.message).join('; '),
    });
  }

  if (error instanceof CircuitOpenError) {
    return sendProblem(reply, {
      type: 'about:blank',
      title: 'Serviço indisponível',
      status: 503,
      detail: error.message,
    });
  }

  if ('statusCode' in error && error.statusCode === 429) {
    return sendProblem(reply, {
      type: 'about:blank',
      title: 'Limite de requisições excedido',
      status: 429,
      detail: error.message,
    });
  }

  request.log.error(error, 'Erro não tratado');

  return sendProblem(reply, {
    type: 'about:blank',
    title: 'Erro interno do servidor',
    status: 500,
    detail: 'Ocorreu um erro inesperado ao processar a requisição.',
  });
}
