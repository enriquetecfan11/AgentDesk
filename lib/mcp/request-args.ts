/**
 * What of an MCP call's arguments is worth keeping: enough to know what the
 * agent asked for, without copying note bodies or secrets into the log.
 */

const MAX_TEXT = 120;
const MAX_ITEMS = 10;
const MAX_KEYS = 20;
const MAX_DEPTH = 3;

const SECRET_KEY = /token|secret|password|authorization|api_?key/i;
const AGENT_TOKEN = /agt_[A-Za-z0-9_-]+/g;

/** Also for tool names and error messages, which can echo what was sent. */
export function clipText(value: string, max = MAX_TEXT): string {
  const clean = value.replace(AGENT_TOKEN, 'agt_[oculto]');
  return clean.length > max ? `${clean.slice(0, max)}… (${clean.length} caracteres)` : clean;
}

function trim(value: unknown, depth: number): unknown {
  if (typeof value === 'string') return clipText(value);
  if (typeof value !== 'object' || value === null) return value;
  if (depth >= MAX_DEPTH) return '…';

  if (Array.isArray(value)) {
    const items = value.slice(0, MAX_ITEMS).map((item) => trim(item, depth + 1));
    return value.length > MAX_ITEMS ? [...items, `… (${value.length} elementos)`] : items;
  }

  return Object.fromEntries(
    Object.entries(value)
      .slice(0, MAX_KEYS)
      .map(([key, item]) => [
        clipText(key),
        SECRET_KEY.test(key) ? '[oculto]' : trim(item, depth + 1),
      ]),
  );
}

export function summarizeArgs(args: Record<string, unknown>): Record<string, unknown> {
  return trim(args, 0) as Record<string, unknown>;
}
