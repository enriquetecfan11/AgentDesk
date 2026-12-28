import { describe, expect, it } from 'vitest';

import { effectiveScopes } from '@/lib/agent-token';
import {
  noteAccessSchema,
  noteCreateSchema,
  noteSubmitSchema,
  noteTransitionSchema,
  noteUpdateSchema,
} from '@/lib/validation';
import {
  actionsFor,
  afterEdit,
  assertEditable,
  assertRevision,
  isOwnNote,
  mayWrite,
  NOTE_ACTIONS,
  NOTE_STATUSES,
  transition,
  type LifecycleState,
  type NoteStatus,
} from './lifecycle';

const note = (status: NoteStatus, over: Partial<LifecycleState> = {}) => ({
  status,
  version: 3,
  approvedVersion: null,
  title: 'Título',
  contentMd: 'Cuerpo',
  ...over,
});

describe('transitions', () => {
  it('follows the review circuit and ties the approval to the version', () => {
    expect(transition('human', 'submit', note('draft')).status).toBe('pending_review');
    expect(transition('human', 'start_review', note('pending_review')).status).toBe('in_review');
    expect(transition('human', 'approve', note('in_review'))).toEqual({
      status: 'approved',
      approvedVersion: 3,
    });
    expect(
      transition('human', 'request_changes', note('approved', { approvedVersion: 3 })),
    ).toEqual({ status: 'changes_requested', approvedVersion: null });
  });

  it('rejects anything not in the table', () => {
    expect(() => transition('human', 'approve', note('draft'))).toThrow();
    expect(() => transition('human', 'submit', note('approved'))).toThrow();
    expect(() => transition('human', 'archive', note('discarded'))).toThrow();
    expect(() => transition('human', 'restore', note('draft'))).toThrow();
  });

  it('restores to approved only while the approval still covers the content', () => {
    expect(transition('human', 'restore', note('archived', { approvedVersion: 3 })).status).toBe(
      'approved',
    );
    expect(transition('human', 'restore', note('archived', { approvedVersion: 2 })).status).toBe(
      'draft',
    );
    expect(transition('human', 'restore', note('discarded')).status).toBe('draft');
  });
});

describe('agent permissions', () => {
  it('leaves submit as the only transition of an agent', () => {
    for (const status of NOTE_STATUSES) {
      for (const action of NOTE_ACTIONS.filter((candidate) => candidate !== 'submit')) {
        expect(() => transition('agent', action, note(status))).toThrow();
      }
    }
    expect(actionsFor('draft', 'agent')).toEqual(['submit']);
    expect(actionsFor('changes_requested', 'agent')).toEqual(['submit']);
    expect(actionsFor('in_review', 'agent')).toEqual([]);
  });

  it('edits only drafts and requested changes', () => {
    for (const status of NOTE_STATUSES) {
      const attempt = () => assertEditable('agent', status);
      if (status === 'draft' || status === 'changes_requested') expect(attempt).not.toThrow();
      else expect(attempt).toThrow();
    }
    expect(() => assertEditable('human', 'approved')).not.toThrow();
    expect(() => assertEditable('human', 'archived')).toThrow();
  });

  it('never gains submit or history beyond the agent permissions', () => {
    expect(effectiveScopes(['notes:submit', 'notes:history'], ['notes:read:shared'])).toEqual([]);
    expect(effectiveScopes(['*'], ['notes:submit'])).toContain('notes:submit');
    expect(effectiveScopes(['*'], ['notes:submit'])).not.toContain('notes:history');
  });

  it('writes a shared note only with a write entry on a non-private note', () => {
    const base = { own: false, shareCanWrite: true, scopes: ['notes:update:shared'] };
    expect(mayWrite({ ...base, visibility: 'shared' })).toBe(true);
    expect(mayWrite({ ...base, visibility: 'private' })).toBe(false);
    expect(mayWrite({ ...base, visibility: 'workspace', shareCanWrite: false })).toBe(false);
  });
});

describe('concurrency', () => {
  it('refuses a stale revision', () => {
    expect(() => assertRevision(4, 4)).not.toThrow();
    expect(() => assertRevision(4, 3)).toThrow();
  });

  it('requires a revision on every replacing write', () => {
    expect(noteUpdateSchema.safeParse({ contentMd: 'x' }).success).toBe(false);
    expect(noteSubmitSchema.safeParse({}).success).toBe(false);
    expect(noteTransitionSchema.safeParse({ action: 'approve' }).success).toBe(false);
    expect(noteAccessSchema.safeParse({ visibility: 'private', shares: [] }).success).toBe(false);
  });
});

describe('versioning', () => {
  it('opens a version and drops the approval when the content changes', () => {
    const approved = note('approved', { approvedVersion: 3 });
    expect(afterEdit(approved, { contentMd: 'Otro' })).toEqual({
      changed: true,
      version: 4,
      approvedVersion: null,
      status: 'draft',
    });
    expect(afterEdit(approved, { title: 'Otro' }).approvedVersion).toBeNull();
  });

  it('keeps both when nothing changed', () => {
    const approved = note('approved', { approvedVersion: 3 });
    expect(afterEdit(approved, { contentMd: 'Cuerpo' })).toEqual({
      changed: false,
      version: 3,
      approvedVersion: 3,
      status: 'approved',
    });
  });
});

describe('delegated authorship', () => {
  const agent = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  it('keeps the declared origin apart from the authenticated author', () => {
    const parsed = noteCreateSchema.parse({
      title: 'Delegada',
      originAuthor: agent,
      authorId: agent,
    });
    expect(parsed.originAuthor).toBe(agent);
    expect(parsed).not.toHaveProperty('authorId');
  });

  it('grants the declared origin nothing', () => {
    const delegated = { authorType: 'agent', authorId: 'someone-else', originAuthor: agent };
    expect(isOwnNote(delegated, agent)).toBe(false);
  });

  // It is recorded on the version the update creates, never on the note.
  it('may be declared per update without becoming an authorship change', () => {
    const parsed = noteUpdateSchema.parse({
      expectedRevision: 1,
      originAuthor: 'otro',
      authorId: 'otro',
    });
    expect(parsed.originAuthor).toBe('otro');
    expect(parsed).not.toHaveProperty('authorId');
  });
});
