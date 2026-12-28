/**
 * Refusals the domain can make, independent of who asked. `lib/api/http.ts`
 * turns them into status codes and `lib/mcp` into tool errors, so REST and MCP
 * answer with the same words.
 */
export class DomainError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}

export const forbidden = (message: string) => new DomainError(message, 403);
export const conflict = (message: string) => new DomainError(message, 409);
export const invalid = (message: string) => new DomainError(message, 422);
