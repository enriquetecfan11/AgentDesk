/**
 * The life of a note: which states exist, who may move it where, and what an
 * edit does to it. Pure, so the domain, the tests and the UI share one table.
 */
import { conflict, forbidden } from '@/lib/domain/errors';

export const NOTE_STATUSES = [
  'draft',
  'pending_review',
  'in_review',
  'changes_requested',
  'approved',
  'archived',
  'discarded',
] as const;
export type NoteStatus = (typeof NOTE_STATUSES)[number];

export const NOTE_STATUS_LABELS: Record<NoteStatus, string> = {
  draft: 'Borrador',
  pending_review: 'Pendiente de revisión',
  in_review: 'En revisión',
  changes_requested: 'Cambios solicitados',
  approved: 'Aprobada',
  archived: 'Archivada',
  discarded: 'Descartada',
};

export const NOTE_ACTIONS = [
  'submit',
  'start_review',
  'approve',
  'request_changes',
  'archive',
  'discard',
  'restore',
] as const;
export type NoteAction = (typeof NOTE_ACTIONS)[number];

export const NOTE_ACTION_LABELS: Record<NoteAction, string> = {
  submit: 'Enviar a revisión',
  start_review: 'Empezar revisión',
  approve: 'Aprobar',
  request_changes: 'Pedir cambios',
  archive: 'Archivar',
  discard: 'Descartar',
  restore: 'Restaurar',
};

const TRANSITIONS: Record<NoteAction, readonly NoteStatus[]> = {
  submit: ['draft', 'changes_requested'],
  start_review: ['pending_review'],
  approve: ['pending_review', 'in_review'],
  request_changes: ['pending_review', 'in_review', 'approved'],
  archive: ['draft', 'pending_review', 'in_review', 'changes_requested', 'approved'],
  discard: ['draft', 'pending_review', 'in_review', 'changes_requested'],
  restore: ['archived', 'discarded'],
};

/** The only transition an agent may ask for. */
const AGENT_ACTIONS: readonly NoteAction[] = ['submit'];

export type ActorKind = 'human' | 'agent';

export type LifecycleState = {
  status: NoteStatus;
  /** Number of the current title and body. */
  version: number;
  /** Version a person approved, while that approval still stands. */
  approvedVersion: number | null;
};

export function actionsFor(status: NoteStatus, actor: ActorKind = 'human'): NoteAction[] {
  return NOTE_ACTIONS.filter(
    (action) =>
      TRANSITIONS[action].includes(status) && (actor === 'human' || AGENT_ACTIONS.includes(action)),
  );
}

export function transition(
  actor: ActorKind,
  action: NoteAction,
  note: LifecycleState,
): { status: NoteStatus; approvedVersion: number | null } {
  if (actor === 'agent' && !AGENT_ACTIONS.includes(action)) {
    throw forbidden('Solo una persona puede revisar, archivar, descartar o restaurar notas');
  }
  if (!TRANSITIONS[action].includes(note.status)) {
    throw conflict(
      `No se puede «${NOTE_ACTION_LABELS[action]}» una nota en estado «${NOTE_STATUS_LABELS[note.status]}»`,
      'invalid_state',
      { status: note.status, allowedStatuses: TRANSITIONS[action] },
    );
  }

  switch (action) {
    case 'submit':
      return { status: 'pending_review', approvedVersion: note.approvedVersion };
    case 'start_review':
      return { status: 'in_review', approvedVersion: note.approvedVersion };
    case 'approve':
      return { status: 'approved', approvedVersion: note.version };
    case 'request_changes':
      return { status: 'changes_requested', approvedVersion: null };
    case 'archive':
      return { status: 'archived', approvedVersion: note.approvedVersion };
    case 'discard':
      return { status: 'discarded', approvedVersion: null };
    case 'restore':
      // An approval still covers the content if it never changed.
      return {
        status: note.approvedVersion === note.version ? 'approved' : 'draft',
        approvedVersion: note.approvedVersion,
      };
  }
}

/** Agents edit drafts and requested changes; a person anything not put away. */
export function assertEditable(actor: ActorKind, status: NoteStatus): void {
  const allowed = NOTE_STATUSES.filter((candidate) =>
    actor === 'agent'
      ? candidate === 'draft' || candidate === 'changes_requested'
      : candidate !== 'archived' && candidate !== 'discarded',
  );

  if (!allowed.includes(status)) {
    throw conflict(
      `La nota no se puede editar en estado «${NOTE_STATUS_LABELS[status]}»`,
      'invalid_state',
      { status, allowedStatuses: allowed },
    );
  }
}

/** A new title or body is a new version, and no approval survives it. */
export function afterEdit(
  note: LifecycleState & { title: string; contentMd: string; categoryId?: string | null },
  changes: { title?: string; contentMd?: string; categoryId?: string | null },
): LifecycleState & { changed: boolean } {
  const changed =
    (changes.title !== undefined && changes.title !== note.title) ||
    (changes.contentMd !== undefined && changes.contentMd !== note.contentMd) ||
    // The category says what kind of document was reviewed.
    (changes.categoryId !== undefined && changes.categoryId !== (note.categoryId ?? null));

  if (!changed) {
    const { status, version, approvedVersion } = note;
    return { changed, status, version, approvedVersion };
  }

  return {
    changed,
    version: note.version + 1,
    approvedVersion: null,
    status: note.status === 'approved' ? 'draft' : note.status,
  };
}

export const STALE_NOTE_MESSAGE =
  'La nota cambió desde la versión que leíste: vuelve a leerla y repite el cambio';

/** Optimistic concurrency: the writer says which revision it read. */
export function assertRevision(current: number, expected: number): void {
  if (current !== expected) {
    throw conflict(STALE_NOTE_MESSAGE, 'revision_conflict', {
      expectedRevision: expected,
      currentRevision: current,
    });
  }
}

/**
 * Who wrote a note, for permissions. Only the authenticated author counts: the
 * declared origin of a delegated note is a label and grants nothing.
 */
export function isOwnNote(
  note: { authorType: string; authorId: string | null },
  agentId: string,
): boolean {
  return note.authorType === 'agent' && note.authorId === agentId;
}

export function mayWrite(input: {
  own: boolean;
  visibility: 'private' | 'shared' | 'workspace';
  shareCanWrite: boolean;
  scopes: readonly string[];
}): boolean {
  if (input.own && input.scopes.includes('notes:update:own')) return true;
  return (
    input.visibility !== 'private' &&
    input.shareCanWrite &&
    input.scopes.includes('notes:update:shared')
  );
}
