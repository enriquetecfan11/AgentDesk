import { describe, expect, it } from 'vitest';

import { slugifyTag, uniqueTagNames } from '@/lib/notes/tags';

describe('tags', () => {
  it('ignores case, accents, hashes and punctuation', () => {
    for (const name of ['#Home Lab', 'home-lab', 'HOME_LAB', 'Hóme  Lab']) {
      expect(slugifyTag(name)).toBe('home-lab');
    }
  });

  it('keeps one name per identity and drops empty ones', () => {
    expect(uniqueTagNames(['Redes', '#redes', '  ', '---', 'DNS'])).toEqual(['Redes', 'DNS']);
  });
});
