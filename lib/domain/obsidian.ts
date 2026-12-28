import 'server-only';

import { randomUUID } from 'node:crypto';

import { and, asc, desc, eq, ilike, inArray, isNull, ne, notInArray, or, sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import {
  noteFolders,
  notes,
  noteTagLinks,
  obsidianFiles,
  obsidianJobs,
  obsidianLinks,
  obsidianLog,
  obsidianRules,
  obsidianSettings,
} from '@/lib/db/schema';
import { logActivity } from '@/lib/domain/activity';
import { conflict, DomainError, invalid } from '@/lib/domain/errors';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { NoteConflictError, NoteNotFoundError, transitionNote } from '@/lib/domain/notes';
import type { NoteAction } from '@/lib/notes/lifecycle';
import { checkDirectory, checkFilePath, SyncError } from '@/lib/obsidian/paths';
import { enqueue } from '@/lib/obsidian/queue';
import { suggestPath, type Rule } from '@/lib/obsidian/rules';
import type { ExportInput, NoteSyncInput, RuleInput, SettingsInput } from '@/lib/obsidian/schemas';
import type {
  JobDTO,
  LogDTO,
  NoteSyncDTO,
  ObsidianOverviewDTO,
  SyncStatus,
  VaultId,
} from '@/lib/obsidian/types';

/**
 * The person's side of the Obsidian integration. Nothing here touches a file:
 * it records decisions and queues them for the worker. Only the human API calls
 * it; agents have no route or tool that reaches it.
 */

export type Person = { id: string; name: string };

/** A worker that has not written for this long is taken to be down. */
const WORKER_STALE_MS = 90_000;

function safely<T>(check: () => T): T {
  try {
    return check();
  } catch (error) {
    if (error instanceof SyncError) throw invalid(error.message);
    throw error;
  }
}

async function settingsRow() {
  await db.insert(obsidianSettings).values({ id: 1 }).onConflictDoNothing();
  const [row] = await db.select().from(obsidianSettings);
  return row;
}

async function assertEnabled() {
  if (!(await settingsRow()).enabled) {
    throw conflict('La integración con Obsidian está desactivada');
  }
}

const isOnline = (seenAt: Date | null) =>
  seenAt !== null && Date.now() - seenAt.getTime() < WORKER_STALE_MS;

const toJob = (row: typeof obsidianJobs.$inferSelect): JobDTO => ({
  id: row.id,
  type: row.type,
  status: row.status,
  attempts: row.attempts,
  error: row.error,
  createdAt: row.createdAt.toISOString(),
});

const toLog = (row: typeof obsidianLog.$inferSelect): LogDTO => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
});

const listRules = () =>
  db.select().from(obsidianRules).orderBy(asc(obsidianRules.sortOrder), asc(obsidianRules.createdAt));

function statusOf(
  link: { state: string; syncedVersion: number } | undefined,
  version: number,
): SyncStatus {
  if (!link) return 'unlinked';
  if (link.state !== 'synced') return link.state as SyncStatus;
  return link.syncedVersion === version ? 'synced' : 'pending';
}

/** The sync state of every linked note, for the list's indicators. */
export async function listSyncStatuses(): Promise<Record<string, SyncStatus>> {
  const rows = await db
    .select({ link: obsidianLinks, version: notes.version })
    .from(obsidianLinks)
    .innerJoin(notes, eq(notes.id, obsidianLinks.noteId));

  return Object.fromEntries(rows.map((row) => [row.link.noteId, statusOf(row.link, row.version)]));
}

// ---------------------------------------------------------------------------
// One note
// ---------------------------------------------------------------------------

async function noteRow(noteId: string) {
  const [row] = await db.select().from(notes).where(eq(notes.id, noteId)).limit(1);
  if (!row) throw new NoteNotFoundError(noteId);
  return row;
}

async function linkRow(noteId: string) {
  const [row] = await db.select().from(obsidianLinks).where(eq(obsidianLinks.noteId, noteId));
  return row;
}

export async function getNoteSync(noteId: string): Promise<NoteSyncDTO> {
  const note = await noteRow(noteId);
  const [settings, link, rules, folders, tags, jobs, log] = await Promise.all([
    settingsRow(),
    linkRow(noteId),
    listRules(),
    db.select({ id: noteFolders.id, parentId: noteFolders.parentId }).from(noteFolders),
    db.select({ tagId: noteTagLinks.tagId }).from(noteTagLinks).where(eq(noteTagLinks.noteId, noteId)),
    db
      .select()
      .from(obsidianJobs)
      .where(eq(obsidianJobs.noteId, noteId))
      .orderBy(desc(obsidianJobs.createdAt))
      .limit(5),
    db
      .select()
      .from(obsidianLog)
      .where(eq(obsidianLog.noteId, noteId))
      .orderBy(desc(obsidianLog.createdAt))
      .limit(15),
  ]);

  const parents = new Map(folders.map((folder) => [folder.id, folder.parentId]));
  const folderIds: string[] = [];
  for (let id = note.folderId; id && !folderIds.includes(id); id = parents.get(id) ?? null) {
    folderIds.push(id);
  }
  const placement = {
    title: note.title,
    folderIds,
    categoryId: note.categoryId,
    tagIds: tags.map((tag) => tag.tagId),
  };
  const suggest = (vault: VaultId) =>
    link?.vault === vault
      ? link.path
      : suggestPath(
          placement,
          vault,
          rules as Rule[],
          vault === 'main' ? settings.mainDefaultDir : settings.discardedDefaultDir,
        );

  return {
    enabled: settings.enabled,
    workerOnline: isOnline(settings.workerSeenAt),
    status: statusOf(link, note.version),
    link: link
      ? {
          vault: link.vault,
          path: link.path,
          syncedVersion: link.syncedVersion,
          syncedHash: link.syncedHash,
          syncedAt: link.syncedAt?.toISOString() ?? null,
          message: link.message,
          externalHash: link.externalHash,
          externalContent: link.externalContent,
        }
      : null,
    suggestions: { main: suggest('main'), discarded: suggest('discarded') },
    jobs: jobs.map(toJob),
    log: log.map(toLog),
  };
}

async function decide(noteId: string, action: NoteAction, revision: number, person: Person) {
  const detail = await transitionNote(
    HUMAN_VIEWER,
    noteId,
    { action, expectedRevision: revision },
    person,
  );
  if (!detail) throw new NoteNotFoundError(noteId);
  await logActivity({
    actor: { type: 'human', id: person.id, name: person.name },
    action: `note.${action}`,
    entityType: 'note',
    entityId: noteId,
    meta: { title: detail.note.title, status: detail.note.status, version: detail.note.version },
  });
  return detail.note;
}

/**
 * The person's authorisation to write a note to a vault. Exporting to the main
 * vault approves it, and to the discarded one discards it, if not already so.
 * Everything that could refuse is checked before the note's state changes.
 */
async function requestExport(noteId: string, input: ExportInput, person: Person): Promise<string> {
  await assertEnabled();
  const path = safely(() => checkFilePath(input.path));
  const note = await noteRow(noteId);
  if (note.revision !== input.expectedRevision) {
    throw new NoteConflictError('La nota cambió: recárgala antes de exportar');
  }

  const [owner] = await db
    .select({ noteId: obsidianLinks.noteId })
    .from(obsidianLinks)
    .where(
      and(
        eq(obsidianLinks.vault, input.vault),
        sql`lower(${obsidianLinks.path}) = lower(${path})`,
        ne(obsidianLinks.noteId, noteId),
      ),
    );
  if (owner) throw conflict('Esa ruta ya pertenece a otra nota');

  const link = await linkRow(noteId);
  if (link && (link.vault !== input.vault || link.path !== path) && !input.move) {
    throw conflict('La nota ya tiene un archivo en otro sitio: confirma que quieres moverlo');
  }

  let current: { status: string; revision: number; version: number } = note;
  if (input.vault === 'main' && current.status !== 'approved') {
    if (current.status === 'draft' || current.status === 'changes_requested') {
      current = await decide(noteId, 'submit', current.revision, person);
    }
    current = await decide(noteId, 'approve', current.revision, person);
  }
  if (input.vault === 'discarded' && current.status !== 'discarded') {
    current = await decide(noteId, 'discard', current.revision, person);
  }

  return enqueue(
    'export',
    noteId,
    { noteId, vault: input.vault, path, expectedVersion: current.version, move: input.move },
    person.name,
  );
}

export async function requestNoteSync(
  noteId: string,
  input: NoteSyncInput,
  person: Person,
): Promise<string> {
  if (input.action === 'export') return requestExport(noteId, input, person);

  await assertEnabled();
  await noteRow(noteId);
  switch (input.action) {
    case 'sync':
      return enqueue('sync', noteId, {}, person.name);
    case 'link': {
      const path = safely(() => checkFilePath(input.path));
      return enqueue('link', noteId, { noteId, vault: input.vault, path }, person.name);
    }
    case 'resolve':
      return enqueue(
        'resolve',
        noteId,
        {
          noteId,
          keep: input.keep,
          expectedRevision: input.expectedRevision,
          externalHash: input.externalHash,
        },
        person.name,
      );
  }
}

/** Forgets the link. The file stays where it is, untouched. */
export async function unlinkNote(noteId: string, person: Person): Promise<void> {
  const [link] = await db
    .delete(obsidianLinks)
    .where(eq(obsidianLinks.noteId, noteId))
    .returning();
  if (!link) throw conflict('La nota no está vinculada');
  await db.insert(obsidianLog).values({
    level: 'info',
    action: 'unlink',
    noteId,
    vault: link.vault,
    path: link.path,
    message: `Desvinculada por ${person.name}`,
  });
}

// ---------------------------------------------------------------------------
// Vaults, rules and history
// ---------------------------------------------------------------------------

export async function getObsidianOverview(): Promise<ObsidianOverviewDTO> {
  const [settings, rules, issues, jobs, log] = await Promise.all([
    settingsRow(),
    listRules(),
    db
      .select({ link: obsidianLinks, title: notes.title, version: notes.version })
      .from(obsidianLinks)
      .innerJoin(notes, eq(notes.id, obsidianLinks.noteId))
      .where(or(ne(obsidianLinks.state, 'synced'), ne(obsidianLinks.syncedVersion, notes.version)))
      .orderBy(asc(notes.title))
      .limit(100),
    db
      .select()
      .from(obsidianJobs)
      .where(inArray(obsidianJobs.status, ['queued', 'running', 'failed']))
      .orderBy(desc(obsidianJobs.createdAt))
      .limit(20),
    db.select().from(obsidianLog).orderBy(desc(obsidianLog.createdAt)).limit(50),
  ]);
  const info = settings.workerInfo as { vaults?: Record<string, { available: boolean }> } | null;
  const online = isOnline(settings.workerSeenAt);
  const available = (id: VaultId) => (online ? (info?.vaults?.[id]?.available ?? null) : null);

  return {
    settings: {
      enabled: settings.enabled,
      scanIntervalSeconds: settings.scanIntervalSeconds,
      mainDefaultDir: settings.mainDefaultDir,
      discardedDefaultDir: settings.discardedDefaultDir,
    },
    worker: {
      online,
      seenAt: settings.workerSeenAt?.toISOString() ?? null,
      vaults: { main: available('main'), discarded: available('discarded') },
    },
    rules: rules.map(({ id, vault, directory, folderId, categoryId, tagId }) => ({
      id,
      vault,
      directory,
      folderId,
      categoryId,
      tagId,
    })),
    issues: issues.map(({ link, title, version }) => ({
      noteId: link.noteId,
      title,
      status: statusOf(link, version),
      message: link.message,
    })),
    jobs: jobs.map(toJob),
    log: log.map(toLog),
  };
}

export async function updateObsidianSettings(input: SettingsInput): Promise<void> {
  await settingsRow();
  const values = { ...input };
  if (values.mainDefaultDir !== undefined) {
    values.mainDefaultDir = safely(() => checkDirectory(values.mainDefaultDir!));
  }
  if (values.discardedDefaultDir !== undefined) {
    values.discardedDefaultDir = safely(() => checkDirectory(values.discardedDefaultDir!));
  }
  await db.update(obsidianSettings).set({ ...values, updatedAt: new Date() });
}

export async function createRule(input: RuleInput): Promise<void> {
  const directory = safely(() => checkDirectory(input.directory));
  const rules = await listRules();
  try {
    await db.insert(obsidianRules).values({
      ...input,
      directory,
      sortOrder: (rules.at(-1)?.sortOrder ?? 0) + 1,
    });
  } catch {
    throw invalid('La carpeta, categoría o etiqueta elegida ya no existe');
  }
}

export async function moveRule(id: string, direction: 'up' | 'down'): Promise<void> {
  const rules = await listRules();
  const from = rules.findIndex((rule) => rule.id === id);
  if (from < 0) throw new DomainError('La regla no existe', 404);
  const to = from + (direction === 'up' ? -1 : 1);
  if (to < 0 || to >= rules.length) return;
  [rules[from], rules[to]] = [rules[to], rules[from]];
  await db.transaction(async (tx) => {
    for (const [sortOrder, rule] of rules.entries()) {
      await tx.update(obsidianRules).set({ sortOrder }).where(eq(obsidianRules.id, rule.id));
    }
  });
}

export async function deleteRule(id: string): Promise<void> {
  await db.delete(obsidianRules).where(eq(obsidianRules.id, id));
}

/** Files seen by the last scan that no note is linked to. */
export async function listUnlinkedFiles(
  vault: VaultId,
  search: string,
  noteId: string | null,
): Promise<{ path: string }[]> {
  const owned = db
    .select({ id: sql<string>`${notes.id}::text` })
    .from(notes)
    .where(noteId ? ne(notes.id, noteId) : undefined);

  return db
    .select({ path: obsidianFiles.path })
    .from(obsidianFiles)
    .leftJoin(
      obsidianLinks,
      and(
        eq(obsidianLinks.vault, obsidianFiles.vault),
        sql`lower(${obsidianLinks.path}) = lower(${obsidianFiles.path})`,
      ),
    )
    .where(
      and(
        eq(obsidianFiles.vault, vault),
        isNull(obsidianLinks.noteId),
        or(isNull(obsidianFiles.noteId), notInArray(obsidianFiles.noteId, owned)),
        search ? ilike(obsidianFiles.path, `%${search.replace(/[\\%_]/g, '\\$&')}%`) : undefined,
      ),
    )
    .orderBy(asc(obsidianFiles.path))
    .limit(50);
}

export async function requestVaultJob(
  input: { type: 'scan' } | { type: 'adopt'; vault: VaultId; path: string },
  person: Person,
): Promise<string> {
  await assertEnabled();
  if (input.type === 'scan') return enqueue('scan', null, {}, person.name);

  const path = safely(() => checkFilePath(input.path));
  const noteId = randomUUID();
  // The new id is not part of what makes two requests the same.
  return enqueue('adopt', null, { noteId, vault: input.vault, path }, person.name, [
    input.vault,
    path,
  ]);
}
