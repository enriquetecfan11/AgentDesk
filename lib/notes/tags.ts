/**
 * The identity of a tag: case, accents and punctuation do not make a new one.
 * "#Home Lab", "home-lab" and "Home_Lab" are the same tag. Pure.
 */
export function slugifyTag(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

/** Trimmed names, one per identity, in the order given. */
export function uniqueTagNames(names: readonly string[]): string[] {
  const seen = new Map<string, string>();
  for (const raw of names) {
    const name = raw.trim().replace(/^#+/, '').replace(/\s+/g, ' ');
    const slug = slugifyTag(name);
    if (slug && !seen.has(slug)) seen.set(slug, name);
  }
  return [...seen.values()];
}
