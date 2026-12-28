/**
 * What AgentDesk reads out of a vault file: title, tags, links and embeds,
 * following Obsidian's conventions. Pure, also used in the browser.
 */
import { parseFrontmatter } from '@/lib/notes/frontmatter';
import { normalizeTitle } from '@/lib/notes/wikilinks';

const IMAGE = /\.(png|jpe?g|gif|webp|avif)$/i;

export const isImagePath = (path: string) => IMAGE.test(path);

export const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
export const parentDir = (path: string) => path.slice(0, Math.max(path.lastIndexOf('/'), 0));
export const titleOf = (path: string) => baseName(path).replace(/\.md$/i, '');

/** Fenced blocks and inline code are text, not markup: they are left alone. */
function outsideCode(content: string, change: (text: string) => string): string {
  return content
    .split(/(^(?:```|~~~)[\s\S]*?(?:^(?:```|~~~)[^\n]*$|(?![\s\S]))|`[^`\n]*`)/m)
    .map((part, index) => (index % 2 === 0 ? change(part) : part))
    .join('');
}

const asList = (value: string | string[] | undefined) =>
  value === undefined ? [] : Array.isArray(value) ? value : value.split(/[,\s]+/);

export function frontmatterOf(content: string) {
  return parseFrontmatter(content.replace(/^\uFEFF/, ''));
}

/** Frontmatter `tags` and inline `#tags`, lower case, without the hash. */
export function tagsOfContent(content: string): string[] {
  const { data, body } = frontmatterOf(content);
  const tags = new Set<string>();
  const add = (raw: string) => {
    const tag = raw.replace(/^#/, '').replace(/\/+$/, '').trim().toLowerCase();
    // A number alone ("#1") is not a tag.
    if (tag && tag.length <= 80 && !/^\d+$/.test(tag)) tags.add(tag);
  };

  for (const tag of [...asList(data.tags), ...asList(data.tag)]) add(tag);
  outsideCode(body, (text) => {
    for (const match of text.matchAll(/(?:^|\s)#([\p{L}\p{N}_/-]+)/gu)) add(match[1]);
    return text;
  });

  return [...tags].slice(0, 100);
}

const WIKI = /(!?)\[\[([^[\]\n]+)\]\]/g;
// The destination may be in angle brackets, which allows spaces.
const MARKDOWN = /(!?)\[([^\]\n]*)\]\((<[^>\n]+>|[^)\s]+)(\s+"[^"\n]*")?\)/g;

const wikiTarget = (raw: string) => raw.split('|')[0].split('#')[0].replace(/\\$/, '').trim();

/** The vault-relative target of a markdown link, or `null` for an outside one. */
function localTarget(destination: string): string | null {
  const raw = destination.replace(/^<|>$/g, '').split('#')[0];
  if (!raw || /^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith('//')) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** Every target a file links or embeds, as written. */
export function linksOfContent(content: string): string[] {
  const found = new Set<string>();
  outsideCode(content, (text) => {
    for (const match of text.matchAll(WIKI)) {
      const target = wikiTarget(match[2]);
      if (target) found.add(target);
    }
    for (const match of text.matchAll(MARKDOWN)) {
      const target = localTarget(match[3]);
      if (target) found.add(target);
    }
    return text;
  });
  return [...found].slice(0, 2000);
}

/** Comparison key of a path: no case, accents or `.md`. */
export const pathKey = (path: string) =>
  path
    .split('/')
    .map(normalizeTitle)
    .join('/')
    .replace(/\.md$/, '');

/** Applies `./` and `../` against the linking file's folder. */
function absoluteTarget(from: string, target: string): string {
  const clean = target.replace(/^\/+/, '');
  if (!/^\.\.?\//.test(clean)) return clean;

  const segments = parentDir(from).split('/').filter(Boolean);
  for (const segment of clean.split('/')) {
    if (segment === '..') segments.pop();
    else if (segment !== '.') segments.push(segment);
  }
  return segments.join('/');
}

/** What is stored for backlinks. */
export const linkKeys = (from: string, content: string) => [
  ...new Set(linksOfContent(content).map((target) => pathKey(absoluteTarget(from, target)))),
];

/** Every key under which a link could mean this file: its name up to its path. */
export function keysFor(path: string): string[] {
  const segments = pathKey(path).split('/');
  return segments.map((_, index) => segments.slice(index).join('/'));
}

/**
 * The file a target means: the full path, then next to the linking file, then
 * by name. Among several, the one in the same folder, then the shortest path.
 */
export function resolveTarget<T extends { path: string }>(
  from: string,
  target: string,
  files: readonly T[],
): T | null {
  const wanted = pathKey(absoluteTarget(from, target));
  if (!wanted) return null;
  const folder = pathKey(parentDir(from));
  const sibling = folder ? `${folder}/${wanted}` : wanted;

  let best: { file: T; rank: number } | null = null;
  for (const file of files) {
    const key = pathKey(file.path);
    // A bare name means the neighbour first; a path means that path first.
    const rank =
      key === sibling && !wanted.includes('/')
        ? 0
        : key === wanted
          ? 1
          : key === sibling
            ? 2
            : key.endsWith(`/${wanted}`)
              ? 3
              : null;
    if (rank === null) continue;
    const closer =
      !best ||
      rank < best.rank ||
      (rank === best.rank &&
        (file.path.length - best.file.path.length || file.path.localeCompare(best.file.path)) < 0);
    if (closer) {
      best = { file, rank };
    }
  }
  return best?.file ?? null;
}

/**
 * The body as the note viewer can show it: embeds and relative links to
 * attachments become links to their bytes, `[[links]]` are left as they are.
 */
export function renderableBody(
  content: string,
  attachmentUrl: (target: string) => string | null,
): string {
  const { body } = frontmatterOf(content);
  // Markdown links first: what the embeds turn into must not be rewritten.
  return outsideCode(body, (text) =>
    text
      .replace(MARKDOWN, (whole, bang: string, label: string, destination: string) => {
        const target = localTarget(destination);
        const url = target ? attachmentUrl(target) : null;
        return url ? `${bang}[${label}](${url})` : whole;
      })
      .replace(WIKI, (whole, bang: string, inner: string) => {
        if (!bang) return whole;
        const target = wikiTarget(inner);
        const url = attachmentUrl(target);
        if (!url) return `[[${inner}]]`;
        const label = baseName(target).replace(/[[\]]/g, '');
        return isImagePath(target) ? `![${label}](${url})` : `[${label}](${url})`;
      }),
  );
}
