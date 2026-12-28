/**
 * Notes against a real PostgreSQL: permissions, concurrency, transitions and
 * isolation between agents, through the MCP tools and the REST handlers.
 *
 * Skipped unless TEST_DATABASE_URL points at a DISPOSABLE database: the
 * migrations are applied to it and rows are left behind.
 *
 *   TEST_DATABASE_URL=postgres://user:pass@host:5432/agentdesk_test npm test
 */
import { randomUUID } from 'node:crypto';

import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { GET as searchRoute } from '@/app/api/v1/notes/search/route';
import { PATCH as patchRoute, GET as getRoute } from '@/app/api/v1/notes/[id]/route';
import { resolveAgentToken, type AgentActor } from '@/lib/auth/agent';
import { db, getSql } from '@/lib/db/client';
import { users } from '@/lib/db/schema';
import { createAgent, createToken } from '@/lib/domain/agents';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { listFolders } from '@/lib/domain/note-organization';
import { setNoteAccess, transitionNote, updateNote } from '@/lib/domain/notes';
import { callTool } from '@/lib/mcp';
import type { NoteAction } from '@/lib/notes/lifecycle';

const url = process.env.TEST_DATABASE_URL;

const ALL = [
  'notes:read:own',
  'notes:read:shared',
  'notes:create',
  'notes:update:own',
  'notes:update:shared',
  'notes:submit',
  'notes:history',
] as const;

type TestAgent = { id: string; secret: string; actor: AgentActor };

describe.skipIf(!url)('notes on PostgreSQL', () => {
  const run = randomUUID().slice(0, 8);
  const title = (name: string) => `${name} ${run}`;
  let alice: TestAgent;
  let bob: TestAgent;
  let reader: TestAgent;
  let reviewer: { id: string; name: string };

  async function agent(name: string, scopes: readonly string[]): Promise<TestAgent> {
    const created = await createAgent({
      name: title(name),
      directAccess: true,
      notePermissions: [...scopes] as never,
      status: 'active',
    });
    const { secret } = await createToken(created.id, { name: 'test', scopes: [...scopes] as never });
    return { id: created.id, secret, actor: (await resolveAgentToken(secret))! };
  }

  /** Calls an MCP tool and parses its answer. */
  async function mcp(who: TestAgent, name: string, args: Record<string, unknown>) {
    const result = await callTool(who.actor, name, args);
    return { isError: result.isError === true, body: JSON.parse(result.content[0].text) };
  }

  async function create(who: TestAgent, name: string, contentMd = 'texto') {
    const { body } = await mcp(who, 'create_note', { title: title(name), contentMd });
    return body.note as { id: string; revision: number; status: string };
  }

  async function share(noteId: string, revision: number, who: TestAgent, canWrite: boolean) {
    await setNoteAccess(HUMAN_VIEWER, noteId, {
      expectedRevision: revision,
      visibility: 'shared',
      shares: [{ agentId: who.id, canWrite }],
    });
  }

  async function decide(noteId: string, action: NoteAction, comment?: string) {
    const { body } = await mcp(alice, 'get_note', { noteId });
    await transitionNote(
      HUMAN_VIEWER,
      noteId,
      { action, comment, expectedRevision: body.note.revision },
      reviewer,
    );
  }

  const request = (who: TestAgent, path: string, init: RequestInit = {}) =>
    new Request(`http://test.local${path}`, {
      ...init,
      headers: { authorization: `Bearer ${who.secret}`, 'content-type': 'application/json' },
    });
  const params = (id: string) => ({ params: Promise.resolve({ id }) });

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.APP_BASE_URL ??= 'http://test.local';
    await migrate(db, { migrationsFolder: 'drizzle' });

    const [user] = await db
      .insert(users)
      .values({ email: `${run}@test.local`, name: 'Revisora', passwordHash: 'x' })
      .returning();
    reviewer = { id: user.id, name: user.name };

    alice = await agent('alice', ALL);
    bob = await agent('bob', ALL);
    reader = await agent('reader', ['notes:read:shared']);
  }, 60_000);

  afterAll(async () => {
    await getSql().end();
  });

  describe('isolation between agents', () => {
    it('keeps a private note out of reads, listings, search and history', async () => {
      const note = await create(alice, 'secreta', `palabraunica${run}`);

      for (const [tool, args] of [
        ['get_note', { noteId: note.id }],
        ['get_note_history', { noteId: note.id }],
        ['get_note_feedback', { noteId: note.id }],
        ['update_note', { noteId: note.id, expectedRevision: 1, contentMd: 'x' }],
        ['submit_note', { noteId: note.id, expectedRevision: 1 }],
      ] as const) {
        const answer = await mcp(bob, tool, args);
        expect(answer.isError, tool).toBe(true);
      }

      const found = await mcp(bob, 'search_notes', { query: `palabraunica${run}` });
      expect(found.body).toMatchObject({ notes: [], total: 0 });

      const rest = await getRoute(request(bob, `/api/v1/notes/${note.id}`), params(note.id));
      expect(rest.status).toBe(404);
    });

    it('does not append to a note the agent cannot read', async () => {
      await create(alice, 'diario');
      const answer = await mcp(bob, 'append_note', { title: title('diario'), contentMd: 'intruso' });

      expect(answer.isError).toBe(true);
      expect(answer.body.code).toBe('title_taken');
    });

    it('lets a read-only share read but not write', async () => {
      const note = await create(alice, 'compartida');
      await share(note.id, note.revision, reader, false);

      expect((await mcp(reader, 'get_note', { noteId: note.id })).isError).toBe(false);
      const write = await mcp(reader, 'append_note', {
        title: title('compartida'),
        contentMd: 'no',
      });
      expect(write.body.code).toBe('missing_scope');
    });

    it('honours a write share and keeps the authenticated author', async () => {
      const note = await create(alice, 'conjunta');
      await share(note.id, note.revision, bob, true);

      const answer = await mcp(bob, 'append_note', {
        title: title('conjunta'),
        contentMd: 'de bob',
        originAuthor: 'alice',
      });
      expect(answer.isError).toBe(false);

      const history = await mcp(alice, 'get_note_history', { noteId: note.id });
      expect(history.body.versions[0]).toMatchObject({ authorId: bob.id, originAuthor: 'alice' });
      expect(history.body.versions[0]).not.toHaveProperty('contentMd');
    });

    it('offers no way to approve, export, delete or share', async () => {
      for (const tool of ['approve_note', 'export_notes', 'delete_note', 'set_note_access']) {
        expect((await callTool(alice.actor, tool, {})).isError, tool).toBe(true);
      }
    });
  });

  describe('search', () => {
    it('finds words deep in the body, without accents and by prefix', async () => {
      const note = await create(alice, 'larga', `${'relleno '.repeat(500)}migración${run}`);

      for (const query of [`migracion${run}`, `migraci`]) {
        const found = await mcp(alice, 'search_notes', { query });
        expect(found.body.notes.map((n: { id: string }) => n.id)).toContain(note.id);
      }

      const rest = await searchRoute(request(alice, `/api/v1/notes/search?q=migracion${run}`));
      const body = await rest.json();
      expect(body.total).toBe(1);
      expect(body.notes[0]).not.toHaveProperty('contentMd');
    });
  });

  describe('concurrency', () => {
    it('keeps every concurrent append', async () => {
      const note = await create(alice, 'registro', 'inicio');
      const lines = Array.from({ length: 12 }, (_, index) => `linea-${index}`);

      const answers = await Promise.all(
        lines.map((line) =>
          mcp(alice, 'append_note', { title: title('registro'), contentMd: line }),
        ),
      );
      expect(answers.filter((answer) => answer.isError)).toEqual([]);

      const { body } = await mcp(alice, 'get_note', { noteId: note.id });
      for (const line of lines) expect(body.note.contentMd).toContain(line);
      expect(body.note.revision).toBe(1 + lines.length);
    });

    it('lets only one of two updates from the same revision win', async () => {
      const note = await create(alice, 'carrera');

      const answers = await Promise.all(
        ['uno', 'dos'].map((contentMd) =>
          mcp(alice, 'update_note', { noteId: note.id, expectedRevision: 1, contentMd }),
        ),
      );
      const failed = answers.filter((answer) => answer.isError);

      expect(failed).toHaveLength(1);
      expect(failed[0].body.code).toBe('revision_conflict');
    });

    it('answers a stale REST update with the current revision', async () => {
      const note = await create(alice, 'obsoleta');
      await mcp(alice, 'update_note', { noteId: note.id, expectedRevision: 1, contentMd: 'v2' });

      const response = await patchRoute(
        request(alice, `/api/v1/notes/${note.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ expectedRevision: 1, contentMd: 'v3' }),
        }),
        params(note.id),
      );

      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({
        code: 'revision_conflict',
        details: { currentRevision: 2 },
      });
    });
  });

  describe('organisation', () => {
    it('lets agents choose folder and category and only suggest tags', async () => {
      const folders = await mcp(alice, 'list_note_options', { kind: 'folders' });
      const folderId = folders.body.folders[0].id;

      const created = await mcp(alice, 'create_note', {
        title: title('clasificada'),
        folderId,
        template: 'Informe',
        suggestedTags: ['Redes', '#redes'],
      });
      expect(created.isError).toBe(false);

      const { body } = await mcp(alice, 'get_note', { noteId: created.body.note.id });
      expect(body.note).toMatchObject({ category: 'informe', suggestedTags: ['Redes'] });
      expect(body.note.contentMd).toContain('## Resumen');
      expect(body.note).not.toHaveProperty('tags');

      const tagged = await patchRoute(
        request(alice, '/x', {
          method: 'PATCH',
          body: JSON.stringify({ expectedRevision: body.note.revision, tags: ['redes'] }),
        }),
        params(created.body.note.id),
      );
      expect(tagged.status).toBe(403);
    });

    it('does not list the tags of notes an agent cannot read', async () => {
      const note = await create(alice, 'etiquetada');
      await updateNote(
        HUMAN_VIEWER,
        note.id,
        { expectedRevision: note.revision, tags: [`oculta-${run}`] },
        { type: 'human', id: reviewer.id, name: reviewer.name },
      );

      const names = async (who: TestAgent) =>
        JSON.stringify((await mcp(who, 'list_note_options', { kind: 'tags' })).body);
      expect(await names(alice)).toContain(`oculta-${run}`);
      expect(await names(bob)).not.toContain(`oculta-${run}`);
    });

    it('keeps the approval when a note moves and drops it when its category changes', async () => {
      const note = await create(alice, 'archivo');
      await mcp(alice, 'submit_note', { noteId: note.id, expectedRevision: 1 });
      await decide(note.id, 'start_review');
      await decide(note.id, 'approve');
      const human = { type: 'human' as const, id: reviewer.id, name: reviewer.name };
      const [folder] = await listFolders();

      const approved = (await mcp(alice, 'get_note', { noteId: note.id })).body.note;
      const moved = await updateNote(
        HUMAN_VIEWER,
        note.id,
        { expectedRevision: approved.revision, folderId: folder.id },
        human,
      );
      expect(moved!.note).toMatchObject({ status: 'approved', version: 1 });

      const changed = await updateNote(
        HUMAN_VIEWER,
        note.id,
        { expectedRevision: moved!.note.revision, category: 'idea' },
        human,
      );
      expect(changed!.note).toMatchObject({ status: 'draft', version: 2, approvedVersion: null });
    });
  });

  describe('transitions', () => {
    it('goes from draft to approved and blocks agent edits on the way', async () => {
      const note = await create(alice, 'ciclo');
      const submitted = await mcp(alice, 'submit_note', { noteId: note.id, expectedRevision: 1 });
      expect(submitted.body.note.status).toBe('pending_review');

      const edit = await mcp(alice, 'update_note', {
        noteId: note.id,
        expectedRevision: submitted.body.note.revision,
        contentMd: 'tarde',
      });
      expect(edit.body.code).toBe('invalid_state');

      await decide(note.id, 'start_review');
      await decide(note.id, 'request_changes', 'falta el resumen');
      const feedback = await mcp(alice, 'get_note_feedback', { noteId: note.id });
      expect(feedback.body).toMatchObject({ status: 'changes_requested' });
      expect(feedback.body.comments[0].body).toBe('falta el resumen');

      const current = await mcp(alice, 'get_note', { noteId: note.id });
      const fixed = await mcp(alice, 'update_note', {
        noteId: note.id,
        expectedRevision: current.body.note.revision,
        contentMd: 'con resumen',
      });
      await mcp(alice, 'submit_note', {
        noteId: note.id,
        expectedRevision: fixed.body.note.revision,
      });
      await decide(note.id, 'start_review');
      await decide(note.id, 'approve');

      const approved = await mcp(alice, 'get_note', { noteId: note.id });
      expect(approved.body.note).toMatchObject({ status: 'approved', approvedVersion: 2 });
      const again = await mcp(alice, 'submit_note', {
        noteId: note.id,
        expectedRevision: approved.body.note.revision,
      });
      expect(again.body.code).toBe('invalid_state');
    });
  });

  it('creates a note once when appends race for a new title, losing none', async () => {
    const name = title('carrera');
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, index) =>
        mcp(alice, 'append_note', { title: name, contentMd: `linea-${index};` }),
      ),
    );
    expect(results.filter((result) => result.isError)).toEqual([]);
    const { body } = await mcp(alice, 'get_note_by_title', { title: name });
    for (let index = 0; index < 12; index += 1) {
      expect(body.note.contentMd).toContain(`linea-${index};`);
    }
  });
});
