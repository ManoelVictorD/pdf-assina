/**
 * Erros da aplicação.
 *
 * Regra A8 da baseline: nenhuma mensagem de erro exposta ao usuário
 * contém stack trace, caminho interno, query ou detalhe de infra.
 * Erro para o usuário = mensagem genérica em pt-BR + código + ID de
 * referência. O detalhe vai só para o log interno.
 */
import { randomUUID } from 'node:crypto';

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly requestId: string;

  constructor(statusCode: number, code: string, message: string, requestId?: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.requestId = requestId ?? randomUUID();
  }
}

export function badRequest(code: string, message: string): AppError {
  return new AppError(400, code, message);
}

export function unprocessable(code: string, message: string): AppError {
  return new AppError(422, code, message);
}

export function tooLarge(code: string, message: string): AppError {
  return new AppError(413, code, message);
}

/** Mensagem pública de um erro desconhecido — nunca vaza o detalhe. */
export function publicErrorBody(err: AppError): {
  error: { code: string; message: string; requestId: string };
} {
  return {
    error: { code: err.code, message: err.message, requestId: err.requestId },
  };
}
