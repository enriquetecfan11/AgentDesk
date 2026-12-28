import { describe, expect, it } from 'vitest';

import {
  keysFor,
  linkKeys,
  linksOfContent,
  renderableBody,
  resolveTarget,
  tagsOfContent,
} from './meta';

const files = [
  { path: 'Ideas.md' },
  { path: 'work/Ideas.md' },
  { path: 'work/deep/Plan de acción.md' },
  { path: 'work/adjuntos/foto final.png' },
];

describe('vault metadata', () => {
  it('reads frontmatter and inline tags, not code or headings', () => {
    const content = [
      '---',
      'tags: [Uno, dos/tres]',
      '---',
      '# Título',
      'Texto #Cuatro y#no, #123 `#codigo`',
      '```',
      '#bloque',
      '```',
    ].join('\n');
    expect(tagsOfContent(content).sort()).toEqual(['cuatro', 'dos/tres', 'uno']);
  });

  it('collects wiki links, embeds and local markdown links only', () => {
    const content =
      '[[Ideas#sec|alias]] ![[foto.png|200]] [a](../x.md) ![](<adjuntos/foto final.png>) [web](https://x.test) `[[no]]`';
    expect(linksOfContent(content)).toEqual([
      'Ideas',
      'foto.png',
      '../x.md',
      'adjuntos/foto final.png',
    ]);
  });

  it('resolves by path, then sibling, then name, preferring the closest', () => {
    const resolve = (from: string, target: string) => resolveTarget(from, target, files)?.path;
    expect(resolve('work/a.md', 'ideas')).toBe('work/Ideas.md');
    expect(resolve('otra/a.md', 'Ideas')).toBe('Ideas.md');
    expect(resolve('a.md', 'work/Ideas')).toBe('work/Ideas.md');
    expect(resolve('a.md', 'plan de accion')).toBe('work/deep/Plan de acción.md');
    expect(resolve('work/deep/x.md', '../adjuntos/foto final.png')).toBe(
      'work/adjuntos/foto final.png',
    );
    expect(resolve('a.md', '../../etc/passwd')).toBeUndefined();
    expect(resolve('a.md', 'nada')).toBeUndefined();
  });

  it('gives the keys a backlink may use', () => {
    expect(keysFor('work/deep/Plan de acción.md')).toContain('plan de accion');
    expect(linkKeys('work/a.md', '[x](./deep/Plan%20de%20acci%C3%B3n.md)')).toEqual([
      'work/deep/plan de accion',
    ]);
  });

  it('turns embeds into links to their bytes and leaves notes and code alone', () => {
    const body = renderableBody(
      '---\na: 1\n---\n![[foto.png|300]] ![[Ideas]] [[Ideas]] ![d](doc.pdf) `![[foto.png]]`',
      (target) => (/\.(png|pdf)$/.test(target) ? `/raw/${target}` : null),
    );
    expect(body).toBe(
      '![foto.png](/raw/foto.png) [[Ideas]] [[Ideas]] ![d](/raw/doc.pdf) `![[foto.png]]`',
    );
  });
});
