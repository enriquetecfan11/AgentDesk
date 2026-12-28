/**
 * Obsidian sync against a real PostgreSQL and temporary vaults: the queue, the
 * worker and the note lifecycle together.
 *
 * Skipped unless TEST_DATABASE_URL points at a DISPOSABLE database. Run with
 * --no-file-parallelism: each integration file applies the migrations.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db, getSql } from '@/lib/db/client';
import { notes, obsidianJobs, users } from '@/lib/db/schema';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { createNote } from '@/lib/domain/notes';
import {
  getNoteSync,
  requestNoteSync,
  updateObsidianSettings,
  type Person,
} from '@/lib/domain/obsidian';
import { claimJob, enqueue, failJob, recoverJobs } from '@/lib/obsidian/queue';
import { createDeps, tick } from '@/lib/obsidian/worker';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('Obsidian sync on PostgreSQL', () => {
  let directory: string;
  let person: Person;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.APP_BASE_URL ??= 'http://test.local';
    await migrate(db, { migrationsFolder: './drizzle' });

    directory = await mkdtemp(path.join(tmpdir(), 'agentdesk-pg-'));
    await mkdir(path.join(directory, 'main'));
    await mkdir(path.join(directory, 'discarded'));

    const [user] = await db
      .insert(users)
      .values({ name: 'Test', email: `${randomUUID()}@test.local`, passwordHash: 'x' })
      .returning();
    person = { id: user.id, name: user.name };
    await db.delete(obsidianJobs);
    await updateObsidianSettings({ enabled: true, scanIntervalSeconds: 3600 });
  });

  afterAll(async () => {
    await updateObsidianSettings({ enabled: false });
    await rm(directory, { recursive: true, force: true });
    await getSql().end();
  });

  const deps = () =>
    createDeps(
      { main: path.join(directory, 'main'), discarded: path.join(directory, 'discarded') },
      0,
    );

  async function drain() {
    const current = deps();
    while (await tick(current, { lastScan: Date.now() }));
  }

  it('approves, exports and imports an outside change as pending', async () => {
    const title = `Obsidian ${randomUUID().slice(0, 8)}`;
    const { note } = await createNote(HUMAN_VIEWER, { title, contentMd: 'uno' } as never, {
      type: 'human',
      ...person,
    });
    await requestNoteSync(
      note.id,
      {
        action: 'export',
        vault: 'main',
        path: `${title}.md`,
        expectedRevision: note.revision,
        move: false,
      },
      person,
    );
    await drain();
    expect((await getNoteSync(note.id)).status).toBe('synced');

    const file = path.join(directory, 'main', `${title}.md`);
    await writeFile(file, (await readFile(file, 'utf8')).replace('uno', 'dos'));
    await requestNoteSync(note.id, { action: 'sync' }, person);
    await drain();

    const [row] = await db.select().from(notes).where(eq(notes.id, note.id));
    expect(row).toMatchObject({ contentMd: 'dos', status: 'pending_review', approvedVersion: null });
  });

  it('queues a pending request once, recovers it and gives up', async () => {
    await db.delete(obsidianJobs);
    const first = await enqueue('scan', null, {}, 'test');
    expect(await enqueue('scan', null, {}, 'test')).toBe(first);

    expect((await claimJob())?.id).toBe(first);
    expect(await claimJob()).toBeNull();
    await recoverJobs();
    const again = (await claimJob())!;
    expect(again.attempts).toBe(2);

    await failJob({ ...again, attempts: 5 }, new Error('disco'));
    const [row] = await db.select().from(obsidianJobs).where(eq(obsidianJobs.id, first));
    expect(row).toMatchObject({ status: 'failed', error: 'disco' });
  });
});
