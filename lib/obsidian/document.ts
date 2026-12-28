/**
 * A vault file as AgentDesk sees it: a frontmatter block and a body.
 *
 * The frontmatter is edited line by line and never re-serialised, so metadata
 * AgentDesk does not know about (nested maps, comments, plugin keys) survives
 * byte for byte. Pure.
 */

import { createHash } from 'node:crypto';

export const ID_KEY = 'agentdesk_id';
export const VERSION_KEY = 'agentdesk_version';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const OPEN = /^---[ \t]*$/;
const CLOSE = /^(---|\.\.\.)[ \t]*$/;

export const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

type Parts = { bom: string; eol: string; frontmatter: string[] | null; body: string[] };

function split(text: string): Parts {
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : '';
  const rest = text.slice(bom.length);
  const eol = rest.includes('\r\n') ? '\r\n' : '\n';
  const lines = rest.split(/\r?\n/);

  if (OPEN.test(lines[0] ?? '')) {
    const end = lines.findIndex((line, index) => index > 0 && CLOSE.test(line));
    if (end > 0) {
      return { bom, eol, frontmatter: lines.slice(1, end), body: lines.slice(end + 1) };
    }
  }

  return { bom, eol, frontmatter: null, body: lines };
}

/** The body as note content: no surrounding blank lines, `\n` endings. */
export function normalizeBody(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/^\n+/, '').replace(/\n+$/, '');
}

export const readBody = (text: string) => normalizeBody(split(text).body.join('\n'));

/**
 * The note a file says it is. `invalid` when the key is there but unreadable or
 * repeated: such a file must not be treated as linked, nor as free.
 */
export function readId(text: string): { id: string | null; invalid: boolean } {
  const values = (split(text).frontmatter ?? [])
    .map((line) => line.match(/^agentdesk_id[ \t]*:(.*)$/)?.[1])
    .filter((value) => value !== undefined);

  if (values.length === 0) return { id: null, invalid: false };
  const value = values[0]!
    .replace(/\s+#.*$/, '')
    .trim()
    .replace(/^(["'])(.*)\1$/, '$2')
    .toLowerCase();

  return values.length === 1 && UUID.test(value)
    ? { id: value, invalid: false }
    : { id: null, invalid: true };
}

/** Git leaves these when a merge could not be done. */
export const hasMergeMarkers = (text: string) =>
  /^<{7} /m.test(text) && /^>{7} /m.test(text);

export type YamlValue = string | number | string[];

const yaml = (value: YamlValue) =>
  Array.isArray(value)
    ? `[${value.map((item) => JSON.stringify(item)).join(', ')}]`
    : typeof value === 'number'
      ? String(value)
      : JSON.stringify(value);

/** Sets top-level keys, replacing a key with its indented or list lines. */
export function setFrontmatter(text: string, values: Record<string, YamlValue>): string {
  const parts = split(text);
  const lines = [...(parts.frontmatter ?? [])];

  for (const [key, value] of Object.entries(values)) {
    const line = `${key}: ${yaml(value)}`;
    const start = lines.findIndex((candidate) => new RegExp(`^${key}[ \\t]*:`).test(candidate));
    if (start < 0) {
      lines.push(line);
      continue;
    }
    let end = start + 1;
    while (end < lines.length && /^([ \t]+\S|-([ \t]|$))/.test(lines[end])) end += 1;
    lines.splice(start, end - start, line);
  }

  const body = parts.frontmatter === null && text !== '' ? ['', ...parts.body] : parts.body;
  return parts.bom + ['---', ...lines, '---', ...body].join(parts.eol);
}

/** Replaces the body, keeping the frontmatter, line endings and spacing. */
export function replaceBody(text: string, content: string): string {
  const parts = split(text);
  const first = parts.body.findIndex((line) => line.trim() !== '');
  const blank = parts.frontmatter === null ? 0 : first < 0 ? 1 : first;
  const head = parts.frontmatter === null ? [] : ['---', ...parts.frontmatter, '---'];

  return (
    parts.bom +
    [...head, ...Array<string>(blank).fill(''), ...normalizeBody(content).split('\n'), ''].join(
      parts.eol,
    )
  );
}
