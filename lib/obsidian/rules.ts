/** Where a note would go. A suggestion: a person confirms it. Pure. */

import { noteFileName } from '@/lib/notes/wikilinks';

import type { VaultId } from './vault';

export type Rule = {
  vault: VaultId;
  directory: string;
  folderId: string | null;
  categoryId: string | null;
  tagId: string | null;
};

export type Placement = {
  title: string;
  /** The note's folder and every folder above it. */
  folderIds: string[];
  categoryId: string | null;
  tagIds: string[];
};

/** The first rule, in order, whose conditions all hold. */
export function suggestPath(
  note: Placement,
  vault: VaultId,
  rules: Rule[],
  defaultDirectory: string,
): string {
  const rule = rules.find(
    (candidate) =>
      candidate.vault === vault &&
      (!candidate.folderId || note.folderIds.includes(candidate.folderId)) &&
      (!candidate.categoryId || candidate.categoryId === note.categoryId) &&
      (!candidate.tagId || note.tagIds.includes(candidate.tagId)),
  );
  const directory = rule ? rule.directory : defaultDirectory;
  const name = noteFileName(note.title)
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\.md$/, '')
    .replace(/^[.\s-]+/, '')
    .slice(0, 60)
    .replace(/[.\s-]+$/, '');
  const file = `${name || 'Sin título'}.md`;

  return (directory ? `${directory}/${file}` : file).normalize('NFC');
}
