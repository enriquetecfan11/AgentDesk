/**
 * A small, safe GitHub Flavored Markdown parser.
 *
 * It produces a tree of plain JSON nodes instead of an HTML string, so the
 * renderer builds React elements directly and there is no `dangerouslySetInnerHTML`
 * anywhere in the application. Nothing a note contains can inject markup: raw
 * HTML stays text and URLs with an unexpected scheme are dropped.
 *
 * Covers headings (ATX and setext), emphasis, code (spans, fenced, indented),
 * nested lists and task lists, nested quotes, tables, rules, links (inline,
 * reference and automatic), images, footnotes and `[[wiki links]]`. Every
 * newline inside a paragraph is a line break, as in Obsidian.
 */

import { normalizeTitle } from './wikilinks';

export type InlineNode =
  | { type: 'text'; value: string }
  | { type: 'strong'; children: InlineNode[] }
  | { type: 'em'; children: InlineNode[] }
  | { type: 'del'; children: InlineNode[] }
  | { type: 'code'; value: string }
  | { type: 'link'; href: string; children: InlineNode[] }
  | { type: 'wikilink'; target: string }
  | { type: 'image'; src: string; alt: string }
  | { type: 'footnote'; label: string }
  | { type: 'br' };

export type ListItem = {
  checked: boolean | null;
  children: InlineNode[];
  /** Anything after the first paragraph of the item, such as a nested list. */
  blocks?: BlockNode[];
};

export type Align = 'left' | 'center' | 'right' | null;

export type BlockNode =
  | { type: 'heading'; level: number; children: InlineNode[] }
  | { type: 'paragraph'; children: InlineNode[] }
  | { type: 'list'; ordered: boolean; start?: number; items: ListItem[] }
  | { type: 'code'; lang: string | null; value: string }
  | { type: 'quote'; blocks: BlockNode[] }
  | { type: 'table'; align: Align[]; header: InlineNode[][]; rows: InlineNode[][][] }
  | { type: 'footnotes'; items: { label: string; children: InlineNode[] }[] }
  | { type: 'hr' };

const MAX_DEPTH = 12;
/** How far a `[` looks for its `]`: keeps pathological input linear. */
const MAX_LABEL = 1000;

type Context = { links: Map<string, string>; footnotes: Set<string> };
const emptyContext = (): Context => ({ links: new Map(), footnotes: new Set() });

/** Any ASCII punctuation can be escaped with a backslash. */
const ESCAPABLE = /[!-/:-@[-`{-~]/;

const HR = /^ {0,3}([-*_])(\s*\1){2,}\s*$/;
const HEADING = /^ {0,3}(#{1,6})(?:\s+(.*?))??(?:\s+#+)?\s*$/;
const FENCE = /^( {0,3})(`{3,}|~{3,})\s*([^`\s]*)[^`]*$/;
const QUOTE = /^ {0,3}>/;
const ITEM = /^( *)([-*+]|\d{1,9}[.)])(?:( +)(.*))?$/;
const DELIMITER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

/** `http`, `https`, `mailto` and relative addresses; anything else is empty. */
export function safeUrl(url: string): string {
  // Browsers ignore control characters inside a scheme, so the check does too.
  const scheme = url.replace(/[\u0000-\u0020]/g, '').match(/^([a-z][a-z0-9+.-]*):/i);
  return !scheme || /^(https?|mailto)$/i.test(scheme[1]) ? url : '';
}

const indentOf = (line: string) => line.length - line.trimStart().length;

function isBlockStart(line: string): boolean {
  return (
    HEADING.test(line) ||
    FENCE.test(line) ||
    QUOTE.test(line) ||
    /^ {0,3}([-*+]|1[.)])\s+\S/.test(line) ||
    HR.test(line)
  );
}

/** The cells of a table row. Pipes inside code, `[[links]]` or escaped stay. */
function splitRow(line: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let code = false;
  let wiki = false;
  const text = line.trim().replace(/^\|/, '');

  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '\\' && text[i + 1] === '|') {
      cell += wiki ? '|' : '\\|';
      i += 1;
      continue;
    }
    if (text[i] === '`') code = !code;
    if (text.startsWith('[[', i)) wiki = true;
    if (text.startsWith(']]', i)) wiki = false;
    if (text[i] === '|' && !code && !wiki) {
      cells.push(cell.trim());
      cell = '';
    } else {
      cell += text[i];
    }
  }
  if (cell.trim()) cells.push(cell.trim());

  return cells;
}

export function parseMarkdown(source: string): BlockNode[] {
  const context = emptyContext();
  const footnotes: { label: string; text: string }[] = [];
  const lines: string[] = [];
  let fence: string | null = null;

  // Definitions can come after their use, so they are collected first.
  for (const line of source.replace(/\r\n?/g, '\n').split('\n')) {
    const marker = line.match(FENCE)?.[2];
    if (fence) {
      if (line.trim().startsWith(fence)) fence = null;
    } else if (marker) {
      fence = marker;
    } else {
      const footnote = line.match(/^ {0,3}\[\^([^\]\s]+)\]:\s*(.*)$/);
      if (footnote) {
        context.footnotes.add(footnote[1]);
        footnotes.push({ label: footnote[1], text: footnote[2] });
        continue;
      }
      const link = line.match(
        /^ {0,3}\[([^\]^[][^\][]*)\]:\s*<?([^\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*$/,
      );
      if (link) {
        context.links.set(link[1].toLowerCase(), link[2]);
        continue;
      }
    }
    lines.push(line);
  }

  const blocks = parseBlocks(lines, context, 0);
  if (footnotes.length > 0) {
    blocks.push({
      type: 'footnotes',
      items: footnotes.map(({ label, text }) => ({
        label,
        children: parseInline(text, 0, context),
      })),
    });
  }

  return blocks;
}

function parseBlocks(lines: string[], context: Context, depth: number): BlockNode[] {
  if (depth > MAX_DEPTH) {
    return [{ type: 'paragraph', children: [{ type: 'text', value: lines.join('\n') }] }];
  }

  const blocks: BlockNode[] = [];
  const inline = (text: string) => parseInline(text, 0, context);
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];

    if (line.trim() === '') {
      index += 1;
      continue;
    }

    // Fenced code: everything inside is literal.
    const fence = line.match(FENCE);
    if (fence) {
      const [, indent, marker, lang] = fence;
      const body: string[] = [];
      index += 1;

      while (index < lines.length && !lines[index].trim().startsWith(marker)) {
        body.push(lines[index].slice(Math.min(indent.length, indentOf(lines[index]))));
        index += 1;
      }

      index += 1; // closing fence
      blocks.push({ type: 'code', lang: lang || null, value: body.join('\n') });
      continue;
    }

    if (/^( {4}|\t)/.test(line) && !ITEM.test(line)) {
      const body: string[] = [];
      while (index < lines.length && /^( {4}|\t|\s*$)/.test(lines[index])) {
        body.push(lines[index].replace(/^( {4}|\t)/, ''));
        index += 1;
      }
      blocks.push({ type: 'code', lang: null, value: body.join('\n').replace(/\n+$/, '') });
      continue;
    }

    if (HR.test(line)) {
      blocks.push({ type: 'hr' });
      index += 1;
      continue;
    }

    const heading = line.match(HEADING);
    if (heading) {
      blocks.push({
        type: 'heading',
        level: heading[1].length,
        children: inline((heading[2] ?? '').trim()),
      });
      index += 1;
      continue;
    }

    if (QUOTE.test(line)) {
      const body: string[] = [];
      while (
        index < lines.length &&
        (QUOTE.test(lines[index]) ||
          // Lazy continuation of the quoted paragraph.
          (lines[index].trim() !== '' && !isBlockStart(lines[index]) && body.at(-1)?.trim()))
      ) {
        body.push(lines[index].replace(/^ {0,3}>\s?/, ''));
        index += 1;
      }
      blocks.push({ type: 'quote', blocks: parseBlocks(body, context, depth + 1) });
      continue;
    }

    if (line.includes('|') && DELIMITER.test(lines[index + 1] ?? '')) {
      const header = splitRow(line);
      const marks = splitRow(lines[index + 1]);

      if (header.length === marks.length) {
        const align: Align[] = marks.map((mark) => {
          if (mark.startsWith(':') && mark.endsWith(':')) return 'center';
          if (mark.endsWith(':')) return 'right';
          return mark.startsWith(':') ? 'left' : null;
        });
        const rows: InlineNode[][][] = [];
        index += 2;

        while (index < lines.length && lines[index].trim() !== '' && !isBlockStart(lines[index])) {
          const cells = splitRow(lines[index]);
          rows.push(header.map((_, column) => inline(cells[column] ?? '')));
          index += 1;
        }

        blocks.push({ type: 'table', align, header: header.map(inline), rows });
        continue;
      }
    }

    const first = line.match(ITEM);
    if (first && (first[4] !== undefined || blocks.at(-1)?.type !== 'paragraph')) {
      const ordered = !/^[-*+]$/.test(first[2]);
      const base = first[1].length;
      const items: ListItem[] = [];

      while (index < lines.length) {
        const item = lines[index].match(ITEM);
        if (!item || HR.test(lines[index])) break;
        if (!/^[-*+]$/.test(item[2]) !== ordered || item[1].length < base) break;

        const content = item[1].length + item[2].length + Math.min((item[3] ?? ' ').length, 4);
        const task = (item[4] ?? '').match(/^\[([ xX])\](?:\s+(.*))?$/);
        const body = [task ? (task[2] ?? '') : (item[4] ?? '')];
        index += 1;

        while (index < lines.length) {
          const next = lines[index];
          if (next.trim() === '') {
            const after = lines.slice(index + 1).find((candidate) => candidate.trim() !== '');
            if (after === undefined || indentOf(after) <= item[1].length) break;
            body.push('');
          } else if (indentOf(next) > item[1].length) {
            body.push(next.slice(Math.min(content, indentOf(next))));
          } else if (!ITEM.test(next) && !isBlockStart(next) && body.at(-1)?.trim()) {
            body.push(next.trim());
          } else {
            break;
          }
          index += 1;
        }

        const inner = parseBlocks(body, context, depth + 1);
        const lead = inner[0]?.type === 'paragraph' ? inner[0] : null;
        const rest = lead ? inner.slice(1) : inner;
        items.push({
          checked: task ? task[1].toLowerCase() === 'x' : null,
          children: lead ? lead.children : [],
          ...(rest.length > 0 ? { blocks: rest } : {}),
        });

        // A blank line between items keeps the same list.
        let next = index;
        while (next < lines.length && lines[next].trim() === '') next += 1;
        const following = lines[next]?.match(ITEM);
        if (following && !/^[-*+]$/.test(following[2]) === ordered) index = next;
      }

      const start = ordered ? Number.parseInt(first[2], 10) : 1;
      blocks.push({ type: 'list', ordered, ...(start !== 1 ? { start } : {}), items });
      continue;
    }

    // Paragraph: consecutive lines that do not open another block.
    const paragraph: string[] = [line.trim()];
    let level = 0;
    index += 1;

    while (index < lines.length && lines[index].trim() !== '') {
      const underline = lines[index].match(/^ {0,3}(=+|-+)\s*$/);
      if (underline) {
        level = underline[1][0] === '=' ? 1 : 2;
        index += 1;
        break;
      }
      if (
        isBlockStart(lines[index]) ||
        (lines[index].includes('|') && DELIMITER.test(lines[index + 1] ?? ''))
      ) {
        break;
      }
      paragraph.push(lines[index].trim());
      index += 1;
    }

    const children = inline(paragraph.join('\n'));
    blocks.push(level ? { type: 'heading', level, children } : { type: 'paragraph', children });
  }

  return blocks;
}

/** Index of the `]` closing the `[` at `start`, allowing nested brackets. */
function closingBracket(source: string, start: number): number {
  let open = 0;
  const end = Math.min(source.length, start + MAX_LABEL);
  for (let i = start; i < end; i += 1) {
    if (source[i] === '\\') i += 1;
    else if (source[i] === '[') open += 1;
    else if (source[i] === ']' && --open === 0) return i;
  }
  return -1;
}

/** `[text](href "title")`, `[text][ref]` or `[ref]`, starting at the `[`. */
function matchLink(
  source: string,
  start: number,
  depth: number,
  context: Context,
): { href: string; children: InlineNode[]; end: number } | null {
  const close = closingBracket(source, start);
  if (close < 0) return null;
  const label = source.slice(start + 1, close);
  const children = () => parseInline(label, depth + 1, context, true);

  if (source[close + 1] === '(') {
    let open = 0;
    const limit = Math.min(source.length, close + 4000);
    for (let i = close + 1; i < limit; i += 1) {
      if (source[i] === '(') open += 1;
      else if (source[i] === ')' && --open === 0) {
        const inside = source.slice(close + 2, i).trim();
        const parts = inside.match(/^<([^>]*)>|^(\S*)/);
        return { href: safeUrl(parts?.[1] ?? parts?.[2] ?? ''), children: children(), end: i + 1 };
      }
    }
    return null;
  }

  let key = label;
  let end = close + 1;
  if (source[close + 1] === '[') {
    const second = closingBracket(source, close + 1);
    if (second > 0) {
      key = source.slice(close + 2, second) || label;
      end = second + 1;
    }
  }
  const href = context.links.get(key.toLowerCase());
  return href === undefined ? null : { href: safeUrl(href), children: children(), end };
}

/** A bare `https://…` or `www.…`, without the punctuation that follows it. */
function matchAutolink(source: string, start: number): { href: string; end: number } | null {
  if (/[\p{L}\p{N}]/u.test(source[start - 1] ?? '')) return null;
  const found = /^(https?:\/\/|www\.)[^\s<]+/i.exec(source.slice(start, start + 2000));
  if (!found) return null;

  let text = found[0].replace(/[.,:;!?"'*_~]+$/, '');
  while (text.endsWith(')') && text.split(')').length > text.split('(').length) {
    text = text.slice(0, -1);
  }
  if (text.length <= found[1].length) return null;

  return { href: text.startsWith('www.') ? `http://${text}` : text, end: start + text.length };
}

function matchEmphasis(
  source: string,
  start: number,
  depth: number,
  context: Context,
): { node: InlineNode; end: number } | null {
  const patterns: { marker: string; type: 'strong' | 'em' | 'del' }[] = [
    { marker: '**', type: 'strong' },
    { marker: '__', type: 'strong' },
    { marker: '~~', type: 'del' },
    { marker: '*', type: 'em' },
    { marker: '_', type: 'em' },
  ];

  for (const { marker, type } of patterns) {
    if (!source.startsWith(marker, start)) continue;

    const contentStart = start + marker.length;
    const first = source[contentStart];
    // "** texto **" and "2 * 3" are not emphasis.
    if (first === undefined || /\s/.test(first)) continue;

    const close = source.indexOf(marker, contentStart);
    if (close < 0) continue;

    // A closing run longer than the marker ("***") belongs partly to an inner
    // emphasis, so the outer marker takes the tail of the run.
    const char = marker[0];
    let runEnd = close;
    while (source[runEnd] === char) runEnd += 1;

    const closeAt = runEnd - close > marker.length ? runEnd - marker.length : close;

    const content = source.slice(contentStart, closeAt);
    if (content.length === 0 || /\s$/.test(content)) continue;

    // `snake_case` is not emphasis.
    if (marker.startsWith('_') && /[\p{L}\p{N}]/u.test(source[start - 1] ?? '')) continue;

    return {
      node: { type, children: parseInline(content, depth + 1, context) },
      end: closeAt + marker.length,
    };
  }

  return null;
}

export function parseInline(
  source: string,
  depth = 0,
  context: Context = emptyContext(),
  inLink = false,
): InlineNode[] {
  if (depth > MAX_DEPTH) return [{ type: 'text', value: source }];

  const nodes: InlineNode[] = [];
  let buffer = '';
  let index = 0;

  function flush() {
    if (buffer.length > 0) {
      nodes.push({ type: 'text', value: buffer });
      buffer = '';
    }
  }

  function push(node: InlineNode, end: number) {
    flush();
    nodes.push(node);
    index = end;
  }

  while (index < source.length) {
    const char = source[index];

    if (char === '\\' && source[index + 1] === '\n') {
      index += 1;
      continue;
    }

    if (char === '\\' && index + 1 < source.length && ESCAPABLE.test(source[index + 1])) {
      buffer += source[index + 1];
      index += 2;
      continue;
    }

    if (char === '`') {
      let run = 1;
      while (source[index + run] === '`') run += 1;
      const ticks = '`'.repeat(run);
      let close = source.indexOf(ticks, index + run);
      // The closing run has to be exactly as long.
      while (close >= 0 && (source[close + run] === '`' || source[close - 1] === '`')) {
        close = source.indexOf(ticks, close + 1);
      }
      if (close >= 0) {
        let value = source.slice(index + run, close).replace(/\n/g, ' ');
        if (/^ .*\S.* $/.test(value)) value = value.slice(1, -1);
        push({ type: 'code', value }, close + run);
      } else {
        buffer += ticks;
        index += run;
      }
      continue;
    }

    if (char === '<') {
      const angle = /^<((?:https?:\/\/|mailto:)[^\s<>]+|[^\s<>@]+@[^\s<>@]+\.[a-z]{2,})>/i.exec(
        source.slice(index, index + 2000),
      );
      if (angle) {
        const text = angle[1];
        const href = /^[a-z]+:/i.test(text) ? text : `mailto:${text}`;
        push(
          { type: 'link', href, children: [{ type: 'text', value: text }] },
          index + angle[0].length,
        );
        continue;
      }
    }

    if (!inLink && (char === 'h' || char === 'w')) {
      const auto = matchAutolink(source, index);
      if (auto) {
        const text = source.slice(index, auto.end);
        push({ type: 'link', href: auto.href, children: [{ type: 'text', value: text }] }, auto.end);
        continue;
      }
    }

    if (char === '!' && source[index + 1] === '[') {
      const image = matchLink(source, index + 1, depth, context);
      if (image) {
        push({ type: 'image', src: image.href, alt: plainText(image.children) }, image.end);
        continue;
      }
    }

    if (char === '[' && source[index + 1] === '[') {
      const close = source.indexOf(']]', index + 2);
      if (close > index) {
        // `[[Nota|texto visible]]` and `[[Nota#Sección]]` are both accepted.
        const target = source.slice(index + 2, close).split('|')[0].split('#')[0].trim();
        push({ type: 'wikilink', target }, close + 2);
        continue;
      }
    }

    if (char === '[' && source[index + 1] === '^') {
      const close = source.indexOf(']', index + 2);
      const label = close > 0 ? source.slice(index + 2, close) : '';
      if (context.footnotes.has(label)) {
        push({ type: 'footnote', label }, close + 1);
        continue;
      }
    }

    if (char === '[') {
      const link = matchLink(source, index, depth, context);
      if (link) {
        push({ type: 'link', href: link.href, children: link.children }, link.end);
        continue;
      }
    }

    if (char === '*' || char === '_' || char === '~') {
      const emphasis = matchEmphasis(source, index, depth, context);
      if (emphasis) {
        push(emphasis.node, emphasis.end);
        continue;
      }
    }

    if (char === '\n') {
      push({ type: 'br' }, index + 1);
      continue;
    }

    buffer += char;
    index += 1;
  }

  flush();
  return nodes;
}

// ---------------------------------------------------------------------------
// Plain text
// ---------------------------------------------------------------------------

export function plainText(nodes: InlineNode[]): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case 'text':
          return node.value;
        case 'code':
          return node.value;
        case 'wikilink':
          return node.target;
        case 'image':
          return node.alt;
        case 'br':
          return ' ';
        case 'footnote':
          return '';
        default:
          return plainText(node.children);
      }
    })
    .join('');
}

function blockText(block: BlockNode): string {
  switch (block.type) {
    case 'code':
      return block.value;
    case 'list':
      return block.items
        .map((item) =>
          [plainText(item.children), ...(item.blocks ?? []).map(blockText)]
            .filter(Boolean)
            .join(' • '),
        )
        .join(' • ');
    case 'quote':
      return block.blocks.map(blockText).join(' ');
    case 'table':
      return [block.header, ...block.rows].map((row) => row.map(plainText).join(' ')).join(' ');
    case 'footnotes':
      return block.items.map((item) => plainText(item.children)).join(' ');
    case 'hr':
      return '';
    default:
      return plainText(block.children);
  }
}

/** Flattens blocks to one line of text, then applies the optional limit. */
function blocksToPlainText(blocks: BlockNode[], limit = 0): string {
  const text = blocks.map(blockText).join('\n').replace(/\s+/g, ' ').trim();

  return limit > 0 && text.length > limit ? `${text.slice(0, limit).trimEnd()}…` : text;
}

/** Flattens a note to text: used for list excerpts and for search. */
export function markdownToPlainText(source: string, limit = 0): string {
  return blocksToPlainText(parseMarkdown(source), limit);
}

/** Whether the first block is an H1 that just repeats the note title. */
function repeatsTitle(blocks: BlockNode[], title: string): boolean {
  const first = blocks[0];
  if (!first || first.type !== 'heading' || first.level !== 1) return false;

  const wanted = normalizeTitle(title);
  return wanted.length > 0 && normalizeTitle(plainText(first.children)) === wanted;
}

/**
 * Drops a leading `# Título` when the note's title field already says the same
 * thing. Markdown exports from Obsidian start with the title as a heading, and
 * showing it twice — once as the title, once as the first line — reads as a
 * bug.
 */
export function stripDuplicateTitleHeading(blocks: BlockNode[], title?: string): BlockNode[] {
  if (!title || !repeatsTitle(blocks, title)) return blocks;
  return blocks.slice(1);
}

/**
 * One-line summary for the note list, with the redundant title heading removed
 * so the excerpt adds information instead of echoing the row above it.
 */
export function noteExcerpt(source: string, title: string, limit = 140): string {
  return blocksToPlainText(stripDuplicateTitleHeading(parseMarkdown(source), title), limit);
}

/**
 * Glues appended markdown to the body of a note.
 *
 * Only *newlines* are trimmed at the seam — trailing spaces are meaningful in
 * Markdown (two of them are a hard break), so they are left alone. The result
 * never starts with the separator and never accumulates blank lines at the end.
 */
export function joinNoteContent(
  previous: string,
  addition: string,
  separator = '\n\n',
): string {
  if (previous.length === 0) return addition;
  if (addition.length === 0) return previous;

  return `${previous.replace(/\n+$/, '')}${separator}${addition.replace(/^\n+/, '')}`;
}
