/**
 * Refusals the domain can make, independent of who asked. `lib/api/http.ts`
 * turns them into status codes and `lib/mcp` into tool errors, so REST and MCP
 * answer with the same words, the same `code` and the same way out.
 */
export type ErrorCode =
  | 'forbidden'
  | 'missing_scope'
  | 'not_found'
  | 'conflict'
  | 'revision_conflict'
  | 'revision_required'
  | 'invalid_state'
  | 'title_taken'
  | 'too_large'
  | 'invalid';

/** What the caller can do about it. */
export const ERROR_HINTS: Partial<Record<ErrorCode, string>> = {
  forbidden: 'No lo reintentes: pide a la persona que te dé acceso.',
  missing_scope: 'Este token no puede hacerlo: la persona tiene que emitir otro con ese permiso.',
  not_found: 'No existe o no tienes acceso. Busca la nota de nuevo.',
  revision_conflict: 'Vuelve a leer la nota, aplica tu cambio sobre el texto actual y usa su revision.',
  revision_required: 'Lee la nota y envía su revision como expectedRevision.',
  invalid_state: 'Revisa el estado de la nota y sus comentarios antes de continuar.',
  title_taken: 'Usa otro título.',
  too_large: 'Divide el contenido en varias notas.',
};

export function codeForStatus(status: number): ErrorCode {
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 409) return 'conflict';
  return 'invalid';
}

export class DomainError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: ErrorCode = codeForStatus(status),
    readonly details: Record<string, unknown> | null = null,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}

export const forbidden = (message: string, code?: ErrorCode, details?: Record<string, unknown>) =>
  new DomainError(message, 403, code, details);
export const conflict = (message: string, code?: ErrorCode, details?: Record<string, unknown>) =>
  new DomainError(message, 409, code, details);
export const invalid = (message: string) => new DomainError(message, 422);

/** The body both interfaces send. `error` stays a plain string. */
export function errorBody(error: {
  message: string;
  code: ErrorCode;
  details?: unknown;
}): { error: string; code: ErrorCode; hint?: string; details: unknown } {
  const hint = ERROR_HINTS[error.code];
  return {
    error: error.message,
    code: error.code,
    ...(hint ? { hint } : {}),
    details: error.details ?? null,
  };
}
