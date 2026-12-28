import 'server-only';

import { and, desc, eq, isNull, sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import {
  noteCategories,
  notes,
  noteTagLinks,
  noteTags,
  obsidianFiles,
  obsidianLinks,
  obsidianLog,
} from '@/lib/db/schema';
import { createExternalNote, importExternalVersion } from '@/lib/domain/notes';
import type { Note } from '@/lib/db/schema';

import type { EngineNote, Link, LogEntry, Store } from './engine';

async function toEngineNote(row: Note): Promise<EngineNote> {
  const [category] = row.categoryId
    ? await db
        .select({ name: noteCategories.name })
        .from(noteCategories)
        .where(eq(noteCategories.id, row.categoryId))
    : [];
  const tags = await db
    .select({ name: noteTags.name })
    .from(noteTagLinks)
    .innerJoin(noteTags, eq(noteTags.id, noteTagLinks.tagId))
    .where(eq(noteTagLinks.noteId, row.id))
    .orderBy(noteTags.name);

  return {
    id: row.id,
    title: row.title,
    contentMd: row.contentMd,
    status: row.status,
    revision: row.revision,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    category: category?.name ?? null,
    tags: tags.map((tag) => tag.name),
  };
}

export const toLink = (row: typeof obsidianLinks.$inferSelect): Link => ({
  ...row,
  syncedAt: row.syncedAt?.toISOString() ?? null,
});

/** Errors repeat on every scan; the history keeps one until something changes. */
export async function writeLog(entry: LogEntry): Promise<void> {
  if (entry.level === 'error') {
    const [last] = await db
      .select({ message: obsidianLog.message, action: obsidianLog.action })
      .from(obsidianLog)
      .where(
        and(
          entry.noteId ? eq(obsidianLog.noteId, entry.noteId) : isNull(obsidianLog.noteId),
          entry.vault ? eq(obsidianLog.vault, entry.vault) : isNull(obsidianLog.vault),
        ),
      )
      .orderBy(desc(obsidianLog.createdAt))
      .limit(1);
    if (last && last.action === entry.action && last.message === entry.message) return;
  }
  await db.insert(obsidianLog).values(entry);
}

export const dbStore: Store = {
  async getNote(id) {
    const [row] = await db.select().from(notes).where(eq(notes.id, id)).limit(1);
    return row ? toEngineNote(row) : null;
  },

  async getLink(noteId) {
    const [row] = await db.select().from(obsidianLinks).where(eq(obsidianLinks.noteId, noteId));
    return row ? toLink(row) : null;
  },

  async linkAt(vault, path) {
    const [row] = await db
      .select()
      .from(obsidianLinks)
      .where(and(eq(obsidianLinks.vault, vault), sql`lower(${obsidianLinks.path}) = lower(${path})`));
    return row ? toLink(row) : null;
  },

  async listLinks() {
    return (await db.select().from(obsidianLinks)).map(toLink);
  },

  async saveLink(link) {
    const values = { ...link, syncedAt: link.syncedAt ? new Date(link.syncedAt) : null };
    await db
      .insert(obsidianLinks)
      .values(values)
      .onConflictDoUpdate({ target: obsidianLinks.noteId, set: values });
  },

  async getIndex() {
    return db.select().from(obsidianFiles);
  },

  async saveIndex(vault, files) {
    await db.transaction(async (tx) => {
      await tx.delete(obsidianFiles).where(eq(obsidianFiles.vault, vault));
      for (let start = 0; start < files.length; start += 500) {
        await tx.insert(obsidianFiles).values(files.slice(start, start + 500));
      }
    });
  },

  async importVersion(noteId, expectedRevision, contentMd) {
    return toEngineNote(await importExternalVersion(noteId, expectedRevision, contentMd));
  },

  async createNote(id, title, contentMd) {
    return toEngineNote(await createExternalNote(id, title, contentMd));
  },

  log: writeLog,
};
