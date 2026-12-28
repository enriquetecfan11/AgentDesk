/**
 * The text side of note search. Postgres does the matching (see the
 * `note_search_vector` function in the migrations); this builds the query and
 * the snippet. Pure.
 */

const ACCENTED = 'áàäâãéèëêíìïîóòöôõúùüûñç';
const PLAIN = 'aaaaaeeeeiiiiooooouuuunc';

/** Lowercase without accents, one character for one, like `note_fold` in SQL. */
export function fold(text: string): string {
  let out = '';
  for (const char of text) {
    const lower = char.toLowerCase();
    const index = ACCENTED.indexOf(lower);
    out += index >= 0 ? PLAIN[index] : lower.length === char.length ? lower : char;
  }
  return out;
}

const words = (query: string) => fold(query).match(/[a-z0-9]+/g) ?? [];

/**
 * A `to_tsquery` that also matches the beginning of words, so a half-typed
 * term still finds. Null when the query uses quotes or exclusions, which only
 * `websearch_to_tsquery` understands.
 */
export function prefixQuery(query: string): string | null {
  if (/"|(^|\s)-/.test(query) || /\bor\b/i.test(query)) return null;
  const terms = words(query).slice(0, 12);
  return terms.length > 0 ? terms.map((term) => `${term}:*`).join(' & ') : null;
}

/** The stretch of the body around the first matching word. */
export function snippet(content: string, query: string, length = 160): string {
  const folded = fold(content);
  const hits = words(query)
    .map((term) => folded.indexOf(term))
    .filter((index) => index >= 0);
  const start = Math.max(0, (hits.length > 0 ? Math.min(...hits) : 0) - 40);
  const text = content.slice(start, start + length).replace(/\s+/g, ' ').trim();

  return `${start > 0 ? '…' : ''}${text}${start + length < content.length ? '…' : ''}`;
}
