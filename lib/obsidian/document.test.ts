import { describe, expect, it } from 'vitest';

import { readBody, readId, replaceBody, setFrontmatter } from './document';
import { checkDirectory, checkFilePath } from './paths';
import { suggestPath } from './rules';

const ID = '3f2c1a90-7b4e-4c11-9a5d-0d6e8f1b2c33';

const source = [
  '---',
  '# comentario',
  'aliases:',
  '  - uno',
  '  - dos',
  'plugin:',
  '  nested: { a: 1 }',
  'agentdesk_version: 1',
  '---',
  '',
  'Cuerpo',
  '',
].join('\n');

describe('frontmatter', () => {
  it('adds the id and keeps unknown metadata byte for byte', () => {
    const next = setFrontmatter(source, { agentdesk_id: ID, agentdesk_version: 2 });
    expect(next).toContain('# comentario\naliases:\n  - uno\n  - dos\nplugin:\n  nested: { a: 1 }\n');
    expect(next).toContain('agentdesk_version: 2');
    expect(readId(next)).toEqual({ id: ID, invalid: false });
    expect(readBody(next)).toBe('Cuerpo');
  });

  it('replaces only the body, keeping CRLF', () => {
    const next = replaceBody(source.replace(/\n/g, '\r\n'), 'Nuevo');
    expect(next).toContain('nested: { a: 1 }\r\n');
    expect(next.endsWith('---\r\n\r\nNuevo\r\n')).toBe(true);
  });

  it('creates a block when there is none', () => {
    const next = setFrontmatter('Texto', { agentdesk_id: ID });
    expect(readId(next).id).toBe(ID);
    expect(readBody(next)).toBe('Texto');
  });

  it('does not treat a repeated or unreadable id as free', () => {
    expect(readId(`---\nagentdesk_id: ${ID}\nagentdesk_id: ${ID}\n---\n`).invalid).toBe(true);
    expect(readId('---\nagentdesk_id: nope\n---\n').invalid).toBe(true);
  });
});

describe('paths', () => {
  it.each([
    '../fuera.md',
    '/etc/passwd.md',
    'a/../../b.md',
    '.obsidian/app.md',
    '.git/x.md',
    'a/.oculto.md',
    'a\\b.md',
    'a//b.md',
    'config.json',
    'a/.md',
  ])('refuses %s', (path) => {
    expect(() => checkFilePath(path)).toThrow();
  });

  it('accepts ordinary paths and the root directory', () => {
    expect(checkFilePath('Proyectos/Nota ñ.md')).toBe('Proyectos/Nota ñ.md');
    expect(checkDirectory('')).toBe('');
  });
});

describe('destination rules', () => {
  const note = { title: '../Plan: 2027', folderIds: ['child', 'root'], categoryId: 'c', tagIds: [] };
  const rule = { vault: 'main' as const, folderId: null, categoryId: null, tagId: null };

  it('takes the first match, including an ancestor folder', () => {
    const rules = [
      { ...rule, directory: 'No', tagId: 't' },
      { ...rule, directory: 'Si', folderId: 'root' },
      { ...rule, directory: 'Tarde', categoryId: 'c' },
    ];
    expect(suggestPath(note, 'main', rules, 'AgentDesk')).toMatch(/^Si\/[^/]+\.md$/);
  });

  it('always suggests a path the checks accept', () => {
    expect(() => checkFilePath(suggestPath(note, 'discarded', [], ''))).not.toThrow();
  });
});
