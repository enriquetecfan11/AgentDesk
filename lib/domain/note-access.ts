import 'server-only';

/**
 * Who may see or write which note. The only place that decides it: REST, MCP,
 * search, links and SSE all go through here. Anything not granted is denied.
 *
 *   - A person sees and does everything.
 *   - `read:all` reads every note, private ones included.
 *   - `read:own` reads what the agent wrote.
 *   - `read:shared` reads workspace notes and shared notes that list the agent.
 *   - Writing needs reading, plus `update:own` on its own note or
 *     `update:shared` on a non-private note whose ACL grants it write.
 *   - No agent changes visibility or ACLs, exports or deletes.
 */
import { and, eq, exists, or, sql, type SQL } from 'drizzle-orm';

import type { NoteScope } from '@/lib/agent-token';
import { db } from '@/lib/db/client';
import { noteShares, notes } from '@/lib/db/schema';
import { forbidden } from '@/lib/domain/errors';
import { isOwnNote, mayWrite } from '@/lib/notes/lifecycle';

export type NoteViewer =
  | { type: 'human' }
  | { type: 'agent'; agentId: string; scopes: readonly string[] };

export const HUMAN_VIEWER: NoteViewer = { type: 'human' };

/** `scopes` are the effective ones `requireAgent` resolved, never the raw token's. */
export function agentViewer(actor: { agentId: string; scopes: readonly string[] }): NoteViewer {
  return { type: 'agent', agentId: actor.agentId, scopes: actor.scopes };
}

function may(viewer: NoteViewer, scope: NoteScope): boolean {
  return viewer.type === 'human' || viewer.scopes.includes(scope);
}

export function requireHuman(viewer: NoteViewer, what: string): void {
  if (viewer.type !== 'human') throw forbidden(`Un agente no puede ${what}`);
}

export function requireNotePermission(viewer: NoteViewer, scope: NoteScope): void {
  if (!may(viewer, scope)) {
    throw forbidden(`El token no tiene el scope ${scope}`, 'missing_scope', { scope });
  }
}

/** SQL condition on `notes` for what the viewer may read. Undefined: no limit. */
export function readableNotes(viewer: NoteViewer): SQL | undefined {
  if (viewer.type === 'human' || may(viewer, 'notes:read:all')) return undefined;

  const grants: (SQL | undefined)[] = [];

  if (may(viewer, 'notes:read:own')) {
    grants.push(and(eq(notes.authorType, 'agent'), eq(notes.authorId, viewer.agentId)));
  }

  if (may(viewer, 'notes:read:shared')) {
    const listed = db
      .select({ one: sql`1` })
      .from(noteShares)
      .where(and(eq(noteShares.noteId, notes.id), eq(noteShares.agentId, viewer.agentId)));

    grants.push(
      eq(notes.visibility, 'workspace'),
      and(eq(notes.visibility, 'shared'), exists(listed)),
    );
  }

  return grants.length > 0 ? or(...grants) : sql`false`;
}

export async function canReadNote(viewer: NoteViewer, noteId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: notes.id })
    .from(notes)
    .where(and(eq(notes.id, noteId), readableNotes(viewer)))
    .limit(1);
  return Boolean(row);
}

/** For a note already known to be readable. */
export async function canWriteNote(
  viewer: NoteViewer,
  noteId: string,
  // Pass the transaction when the caller holds a lock on the note.
  executor: Pick<typeof db, 'select'> = db,
): Promise<boolean> {
  if (viewer.type === 'human') return true;

  const [note] = await executor
    .select({
      authorType: notes.authorType,
      authorId: notes.authorId,
      visibility: notes.visibility,
    })
    .from(notes)
    .where(and(eq(notes.id, noteId), readableNotes(viewer)))
    .limit(1);
  if (!note) return false;

  const [share] = await executor
    .select({ canWrite: noteShares.canWrite })
    .from(noteShares)
    .where(and(eq(noteShares.noteId, noteId), eq(noteShares.agentId, viewer.agentId)))
    .limit(1);

  return mayWrite({
    own: isOwnNote(note, viewer.agentId),
    visibility: note.visibility,
    shareCanWrite: share?.canWrite === true,
    scopes: viewer.scopes,
  });
}
