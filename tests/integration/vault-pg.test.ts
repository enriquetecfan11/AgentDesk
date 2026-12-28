/**
 * The vault index, its file operations and agent access against a real
 * PostgreSQL and fictitious vaults of 1,000 notes.
 *
 * Skipped unless TEST_DATABASE_URL points at a DISPOSABLE database. Run with
 * --no-file-parallelism: each integration file applies the migrations.
 */
import { createHash, randomUUID } from 'node:crypto';
import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  symlink,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { and, eq, isNull } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { NOTE_SCOPES } from '@/lib/agent-token';
import { db, getSql } from '@/lib/db/client';
import {
  agents,
  notes,
  obsidianJobs,
  obsidianLinks,
  users,
  vaultFiles,
  vaultProposals,
} from '@/lib/db/schema';
import { agentViewer, HUMAN_VIEWER } from '@/lib/domain/note-access';
import { requestNoteSync, updateObsidianSettings } from '@/lib/domain/obsidian';
import { createNote } from '@/lib/domain/notes';
import {
  createProposal,
  decideProposal,
  getAttachment,
  getFile,
  getJob,
  listDeleted,
  listEntries,
  listProposals,
  listVersions,
  requestOperation,
  searchFiles,
  setAccess,
} from '@/lib/domain/vault';
import { callTool } from '@/lib/mcp';
import { claimJob, recoverJobs } from '@/lib/obsidian/queue';
import { createDeps, runJob, tick } from '@/lib/obsidian/worker';
import { indexVaults } from '@/lib/vault/indexer';
import { vaultOperationSchema, type VaultOperation } from '@/lib/vault/schemas';

import { fixturePath, writeVault } from '../fixtures-vault';

const url = process.env.TEST_DATABASE_URL;
const sha = (text: string) => createHash('sha256').update(text).digest('hex');

describe.skipIf(!url)('Vaults on PostgreSQL', () => {
  let directory: string;
  let main: string;
  let discarded: string;
  let person: { id: string; name: string };
  let agentId: string;

  const deps = () => createDeps({ main, discarded }, 0);
  const index = () => indexVaults(deps().vaults);
  const drain = async () => {
    const current = deps();
    while (await tick(current, { lastScan: Date.now() }));
  };
  const read = (relative: string, root = main) => readFile(path.join(root, relative), 'utf8');
  const present = (relative: string, root = main) =>
    lstat(path.join(root, relative)).then(
      () => true,
      () => false,
    );

  async function row(relative: string, vault: 'main' | 'discarded' = 'main') {
    const [found] = await db
      .select()
      .from(vaultFiles)
      .where(
        and(eq(vaultFiles.vault, vault), eq(vaultFiles.path, relative), isNull(vaultFiles.deletedAt)),
      );
    return found;
  }

  async function run(input: VaultOperation) {
    const jobId = await requestOperation(HUMAN_VIEWER, input, person);
    await drain();
    return getJob(HUMAN_VIEWER, jobId);
  }

  const agent = (scopes: readonly string[] = NOTE_SCOPES) =>
    agentViewer({ agentId, scopes: scopes.filter((scope) => scope !== 'notes:read:all') });

  /** Every visible and hidden file with its content and time: nothing may move. */
  async function snapshot(root: string): Promise<string> {
    const lines: string[] = [];
    for (const item of await readdir(root, { recursive: true, withFileTypes: true })) {
      if (!item.isFile()) continue;
      const file = path.join(item.parentPath, item.name);
      const stat = await lstat(file);
      lines.push(`${file} ${stat.mtimeMs} ${stat.ino} ${sha((await readFile(file)).toString('base64'))}`);
    }
    return sha(lines.sort().join('\n'));
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.APP_BASE_URL ??= 'http://test.local';
    await migrate(db, { migrationsFolder: './drizzle' });

    directory = await mkdtemp(path.join(tmpdir(), 'agentdesk-vault-'));
    main = path.join(directory, 'main');
    discarded = path.join(directory, 'discarded');
    await mkdir(discarded);
    await writeVault(main);

    await db.delete(vaultProposals);
    await db.delete(vaultFiles);
    await db.delete(obsidianLinks);
    await db.delete(obsidianJobs);
    const [user] = await db
      .insert(users)
      .values({ name: 'Ana', email: `${randomUUID()}@test.local`, passwordHash: 'x' })
      .returning();
    person = { id: user.id, name: user.name };
    const [created] = await db
      .insert(agents)
      .values({ name: `Bot ${randomUUID().slice(0, 8)}`, directAccess: true })
      .returning();
    agentId = created.id;
    await updateObsidianSettings({ enabled: true, scanIntervalSeconds: 3600 });
  }, 60_000);

  afterAll(async () => {
    await updateObsidianSettings({ enabled: false });
    await db.delete(vaultFiles);
    await db.delete(vaultProposals);
    await db.delete(obsidianLinks);
    await db.delete(obsidianJobs);
    await rm(directory, { recursive: true, force: true });
    await getSql().end();
  });

  describe('indexing', () => {
    it('indexes 1,000 notes without touching a byte, then only what changed', async () => {
      const before = await snapshot(main);
      const started = Date.now();
      const first = await index();
      const initial = Date.now() - started;
      expect(await snapshot(main)).toBe(before);

      const entries = await listEntries(HUMAN_VIEWER);
      expect(entries.filter((entry) => entry.kind === 'note')).toHaveLength(1000);
      expect(entries.filter((entry) => entry.kind === 'attachment')).toHaveLength(1);
      expect(entries.some((entry) => /\.git|\.obsidian/.test(entry.path))).toBe(false);
      expect(first.added).toBe(entries.length);
      expect(new Set(entries.map((entry) => entry.visibility))).toEqual(new Set(['private']));

      // Files written in the last seconds are deliberately read once more.
      await new Promise((resolve) => setTimeout(resolve, 2100));
      await index();
      const again = Date.now();
      const second = await index();
      const incremental = Date.now() - again;
      expect(second).toMatchObject({ added: 0, changed: 0, renamed: 0, removed: 0 });
      console.info(`[vault] 1.000 notas: inicial ${initial} ms, sin cambios ${incremental} ms`);
      expect(incremental).toBeLessThan(5_000);
    }, 120_000);

    it('searches text and tags, and follows wiki links and backlinks', async () => {
      const found = await searchFiles(HUMAN_VIEWER, { q: 'astronomia', limit: 10, offset: 0 });
      expect(found.total).toBe(500);
      expect(found.files).toHaveLength(10);
      expect((await searchFiles(HUMAN_VIEWER, { tag: '#grupo-3', limit: 100, offset: 0 })).total).toBe(143);

      const file = await getFile(HUMAN_VIEWER, (await row(fixturePath(0))).id);
      expect(file.tags).toEqual(expect.arrayContaining(['ficticia', 'grupo-0', 'area/0']));
      expect(file.links.map((link) => link.kind).sort()).toEqual(['attachment', 'note']);
      expect(file.backlinks.map((link) => link.path)).toEqual([fixturePath(999)]);
    });

    it('keeps identity, access and history across outside renames and edits', async () => {
      const from = fixturePath(1);
      const before = await row(from);
      await setAccess(HUMAN_VIEWER, before.id, { visibility: 'workspace', shares: [] }, { type: 'human', ...person });
      await mkdir(path.join(main, 'movidas'));
      await rename(path.join(main, from), path.join(main, 'movidas/renombrada.md'));
      expect(await index()).toMatchObject({ renamed: 1, added: 1, removed: 0 });
      const moved = await row('movidas/renombrada.md');
      expect(moved).toMatchObject({ id: before.id, visibility: 'workspace', title: 'renombrada' });

      await writeFile(path.join(main, 'movidas/renombrada.md'), 'cambiado fuera\n');
      await index();
      const versions = await listVersions(HUMAN_VIEWER, before.id);
      expect(versions.map((version) => version.number)).toEqual([2, 1]);
      expect(versions[1].content).toBe(before.content);
    });

    it('keeps history of a deleted file and forgets access if other content returns', async () => {
      const target = fixturePath(2);
      const before = await row(target);
      await setAccess(HUMAN_VIEWER, before.id, { visibility: 'workspace', shares: [] }, { type: 'human', ...person });
      await unlink(path.join(main, target));
      await index();
      expect(await row(target)).toBeUndefined();
      expect((await listDeleted(HUMAN_VIEWER)).map((file) => file.id)).toContain(before.id);
      expect((await listVersions(HUMAN_VIEWER, before.id))[0].content).toBe(before.content);

      await writeFile(path.join(main, target), 'otra cosa secreta\n');
      await index();
      expect(await row(target)).toMatchObject({ id: before.id, visibility: 'private' });
    });

    it('does not forget a vault that is not mounted', async () => {
      await rename(main, `${main}.fuera`);
      try {
        const result = await index();
        expect([...result.available]).toEqual(['discarded']);
        expect(result.removed).toBe(0);
      } finally {
        await rename(`${main}.fuera`, main);
      }
    });

    it('survives files it cannot read', async () => {
      await writeFile(path.join(main, 'binaria.md'), Buffer.from([0xff, 0xfe, 0x00]));
      await writeFile(path.join(main, 'nulos.md'), 'a\u0000b');
      await writeFile(path.join(main, 'enorme.md'), 'x'.repeat(1_100_000));
      await index();
      for (const name of ['binaria.md', 'nulos.md', 'enorme.md']) {
        expect((await row(name)).problem, name).toBeTruthy();
      }
    });
  });

  describe('operations', () => {
    it('creates, edits, moves and deletes, preserving line endings and unknown metadata', async () => {
      expect((await run({ op: 'mkdir', vault: 'main', path: 'nueva carpeta' })).status).toBe('succeeded');
      const file = 'nueva carpeta/a.md';
      const original = '\uFEFF---\r\nplugin: {x: 1} # comentario\r\n---\r\nuno\r\n';
      expect((await run({ op: 'create', vault: 'main', path: file, content: original })).status).toBe('succeeded');

      // A browser gives back `\n` endings.
      const edited = original.replace(/\r/g, '').replace('uno', 'dos');
      await run({ op: 'write', vault: 'main', path: file, content: edited, baseHash: sha(original) });
      expect(await read(file)).toBe(original.replace('uno', 'dos'));

      const current = await row(file);
      await run({ op: 'move', vault: 'main', path: file, to: 'nueva carpeta/b.md', baseHash: current.hash });
      expect((await row('nueva carpeta/b.md')).id).toBe(current.id);
      await run({ op: 'move', vault: 'main', path: 'nueva carpeta', to: 'otra/carpeta' });
      expect((await row('otra/carpeta/b.md')).id).toBe(current.id);

      await run({ op: 'delete', vault: 'main', path: 'otra/carpeta/b.md', baseHash: current.hash, confirm: true });
      expect(await present('trash/otra/carpeta/b.md')).toBe(true);
      expect((await row('trash/otra/carpeta/b.md')).id).toBe(current.id);

      await run({ op: 'delete', vault: 'main', path: 'trash/otra/carpeta/b.md', baseHash: current.hash, confirm: true });
      expect(await present('trash/otra/carpeta/b.md')).toBe(false);
      expect((await listVersions(HUMAN_VIEWER, current.id)).length).toBe(2);
    });

    it('never overwrites: stale edits, taken names and concurrent writers', async () => {
      const file = fixturePath(3);
      const base = (await row(file)).hash;
      await writeFile(path.join(main, file), 'escrito por Obsidian\n');
      const stale = await run({ op: 'write', vault: 'main', path: file, content: 'mío', baseHash: base });
      expect(stale).toMatchObject({ status: 'failed', error: expect.stringContaining('conflicto') });
      expect(await read(file)).toBe('escrito por Obsidian\n');

      const taken = await run({ op: 'create', vault: 'main', path: fixturePath(4), content: 'x' });
      expect(taken.status).toBe('failed');
      const clash = await run({ op: 'create', vault: 'main', path: fixturePath(4).toUpperCase().replace('.MD', '.md'), content: 'x' });
      expect(clash.status).toBe('failed');
      const onto = await run({ op: 'move', vault: 'main', path: file, to: fixturePath(4), baseHash: sha('escrito por Obsidian\n') });
      expect(onto.status).toBe('failed');
      expect(await read(fixturePath(4))).toContain('Nota 4');

      const shared = (await row(fixturePath(5))).hash;
      const ids = await Promise.all(
        ['primero', 'segundo', 'tercero'].map((content) =>
          requestOperation(HUMAN_VIEWER, { op: 'write', vault: 'main', path: fixturePath(5), content, baseHash: shared }, person),
        ),
      );
      await drain();
      const results = await Promise.all(ids.map((id) => getJob(HUMAN_VIEWER, id)));
      expect(results.filter((job) => job.status === 'succeeded')).toHaveLength(1);
      expect(results.filter((job) => job.status === 'failed')).toHaveLength(2);
    });

    it('can repeat every operation after a restart without duplicating anything', async () => {
      const operations: VaultOperation[] = [
        { op: 'mkdir', vault: 'main', path: 'rec' },
        { op: 'create', vault: 'main', path: 'rec/a.md', content: 'uno\n' },
        { op: 'write', vault: 'main', path: 'rec/a.md', content: 'dos\n', baseHash: sha('uno\n') },
        { op: 'move', vault: 'main', path: 'rec/a.md', to: 'rec/b.md', baseHash: sha('dos\n') },
        { op: 'delete', vault: 'main', path: 'rec/b.md', baseHash: sha('dos\n'), confirm: true },
      ];
      for (const operation of operations) {
        await requestOperation(HUMAN_VIEWER, operation, person);
        // The worker does the work and dies before recording it.
        const job = (await claimJob())!;
        await runJob(deps(), job);
        await recoverJobs();
        await drain();
        const [after] = await db.select().from(obsidianJobs).where(eq(obsidianJobs.id, job.id));
        expect(after, operation.op).toMatchObject({ status: 'succeeded', attempts: 2 });
        // The text does not stay in the queue.
        expect(after.payload).not.toHaveProperty('content');
      }
      expect(await readdir(path.join(main, 'rec'))).toEqual([]);
      expect(await readdir(path.join(main, 'trash/rec'))).toEqual(['b.md']);
    });

    it('asks to confirm deletions and keeps hidden files and links safe', async () => {
      expect(vaultOperationSchema.safeParse({ op: 'delete', vault: 'main', path: 'x.md' }).success).toBe(false);

      await mkdir(path.join(main, 'trash/con-git/.git'), { recursive: true });
      await writeFile(path.join(main, 'trash/con-git/nota.md'), 'x');
      const refused = await run({ op: 'delete', vault: 'main', path: 'trash/con-git', confirm: true });
      expect(refused.status).toBe('failed');
      expect(await present('trash/con-git/nota.md')).toBe(true);
      // Nothing else changed either: the file keeps its access.
      await index();
      const kept = await row('trash/con-git/nota.md');
      await setAccess(HUMAN_VIEWER, kept.id, { visibility: 'workspace', shares: [] }, { type: 'human', ...person });
      await run({ op: 'delete', vault: 'main', path: 'trash/con-git', confirm: true });
      expect(await row('trash/con-git/nota.md')).toMatchObject({ visibility: 'workspace' });
      await rm(path.join(main, 'trash/con-git'), { recursive: true });
      await index();
    });

    it('refuses traversal, hidden paths and symbolic links', async () => {
      for (const bad of ['../fuera.md', '/etc/x.md', '.git/x.md', 'a/../../x.md', '.obsidian/a.md']) {
        await expect(
          requestOperation(HUMAN_VIEWER, { op: 'create', vault: 'main', path: bad, content: '' }, person),
          bad,
        ).rejects.toThrow();
      }
      await expect(
        requestOperation(HUMAN_VIEWER, { op: 'delete', vault: 'main', path: '.git', confirm: true }, person),
      ).rejects.toThrow();

      const outside = path.join(directory, 'secreto');
      await mkdir(outside);
      await writeFile(path.join(outside, 's.md'), 'fuera del vault');
      await symlink(outside, path.join(main, 'enlace'));
      await symlink(path.join(outside, 's.md'), path.join(main, 'archivo-enlace.md'));
      await index();
      expect(await row('enlace/s.md')).toBeUndefined();
      expect(await row('archivo-enlace.md')).toBeUndefined();

      for (const operation of [
        { op: 'create', vault: 'main', path: 'enlace/nuevo.md', content: 'x' },
        { op: 'move', vault: 'main', path: fixturePath(6), to: 'enlace/robado.md', baseHash: (await row(fixturePath(6))).hash },
        { op: 'delete', vault: 'main', path: 'enlace', confirm: true },
        { op: 'write', vault: 'main', path: 'archivo-enlace.md', content: 'x', baseHash: sha('fuera del vault') },
      ] as VaultOperation[]) {
        expect((await run(operation)).status, JSON.stringify(operation)).toBe('failed');
      }
      expect(await readdir(outside)).toEqual(['s.md']);
      expect(await read('s.md', outside)).toBe('fuera del vault');
      await unlink(path.join(main, 'enlace'));
      await unlink(path.join(main, 'archivo-enlace.md'));
    });

    it('serves an attachment through the worker', async () => {
      const [attachment] = await db.select().from(vaultFiles).where(eq(vaultFiles.path, 'adjuntos/diagrama.png'));
      const current = deps();
      let done = false;
      const worker = (async () => {
        while (!done) {
          await tick(current, { lastScan: Date.now() });
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
      })();
      const { bytes } = await getAttachment(HUMAN_VIEWER, attachment.id);
      done = true;
      await worker;
      expect(bytes.subarray(1, 4).toString()).toBe('PNG');
    });

    it('refuses everything while the integration is off', async () => {
      await updateObsidianSettings({ enabled: false });
      await expect(
        requestOperation(HUMAN_VIEWER, { op: 'mkdir', vault: 'main', path: 'no' }, person),
      ).rejects.toMatchObject({ status: 409 });
      await updateObsidianSettings({ enabled: true });
    });

    it('brings an edit of a synchronised note in as pending review', async () => {
      const title = `Vinculada ${randomUUID().slice(0, 8)}`;
      const { note } = await createNote(HUMAN_VIEWER, { title, contentMd: 'aprobado' } as never, { type: 'human', ...person });
      await requestNoteSync(note.id, { action: 'export', vault: 'main', path: `sync/${title}.md`, expectedRevision: note.revision, move: false }, person);
      await drain();
      const file = await row(`sync/${title}.md`);
      expect((await getFile(HUMAN_VIEWER, file.id)).note).toMatchObject({ noteId: note.id });

      await run({ op: 'write', vault: 'main', path: file.path, content: file.content.replace('aprobado', 'editado'), baseHash: file.hash });
      const [after] = await db.select().from(notes).where(eq(notes.id, note.id));
      expect(after).toMatchObject({ contentMd: 'editado', status: 'pending_review' });

      await run({ op: 'move', vault: 'main', path: file.path, to: 'sync/otra.md', baseHash: (await row(file.path)).hash });
      const [link] = await db.select().from(obsidianLinks).where(eq(obsidianLinks.noteId, note.id));
      expect(link).toMatchObject({ path: 'sync/otra.md', state: 'synced' });

      await run({ op: 'delete', vault: 'main', path: 'sync', confirm: true });
      expect(await db.select().from(obsidianLinks).where(eq(obsidianLinks.noteId, note.id))).toEqual([]);
      expect(await db.select().from(notes).where(eq(notes.id, note.id))).toHaveLength(1);
    });
  });

  describe('agents', () => {
    it('see nothing until a person shares it, and no link reveals a hidden file', async () => {
      const file = await row(fixturePath(10));
      expect((await searchFiles(agent(), { limit: 20, offset: 0 })).total).toBe(
        (await db.select().from(vaultFiles).where(and(eq(vaultFiles.visibility, 'workspace'), isNull(vaultFiles.deletedAt)))).length,
      );
      await expect(getFile(agent(), file.id)).rejects.toMatchObject({ status: 404 });
      await expect(listEntries(agent())).rejects.toMatchObject({ status: 403 });
      await expect(listVersions(agent(), file.id)).rejects.toMatchObject({ status: 403 });

      await setAccess(HUMAN_VIEWER, file.id, { visibility: 'shared', shares: [{ agentId, canWrite: false }] }, { type: 'human', ...person });
      const seen = await getFile(agent(), file.id);
      expect(seen.note).toBeNull();
      expect(seen.shares).toEqual([]);
      expect(seen.backlinks).toEqual([]);
      expect(seen.links.every((link) => link.id === null)).toBe(true);
      await expect(getFile(agent([]), file.id)).rejects.toMatchObject({ status: 404 });
    });

    it('cannot write, only propose, and a person decides', async () => {
      const file = await row(fixturePath(10));
      await expect(
        requestOperation(agent(), { op: 'delete', vault: 'main', path: file.path, confirm: true }, person),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        createProposal(agent(), { action: 'update', fileId: file.id, baseHash: file.hash, content: 'x' }),
      ).rejects.toMatchObject({ status: 403 });

      await setAccess(HUMAN_VIEWER, file.id, { visibility: 'shared', shares: [{ agentId, canWrite: true }] }, { type: 'human', ...person });
      const before = await read(file.path);
      const proposal = await createProposal(agent(), { action: 'update', fileId: file.id, baseHash: file.hash, content: 'propuesto\n' });
      await drain();
      expect(await read(file.path)).toBe(before);
      await expect(decideProposal(agent(), proposal.id, 'approve', person)).rejects.toMatchObject({ status: 403 });

      const decisions = await Promise.allSettled([
        decideProposal(HUMAN_VIEWER, proposal.id, 'approve', person),
        decideProposal(HUMAN_VIEWER, proposal.id, 'approve', person),
      ]);
      expect(decisions.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
      await drain();
      expect(await read(file.path)).toBe('propuesto\n');
      expect((await listProposals(agent()))[0]).toMatchObject({ status: 'applied' });
      expect((await listVersions(HUMAN_VIEWER, file.id))[0].author).toContain('aprobado por Ana');
    });

    it('fails a proposal whose file changed, and ignores a rejected one', async () => {
      const file = await row(fixturePath(10));
      const late = await createProposal(agent(), { action: 'update', fileId: file.id, baseHash: file.hash, content: 'tarde' });
      await writeFile(path.join(main, file.path), 'mientras tanto\n');
      await decideProposal(HUMAN_VIEWER, late.id, 'approve', person);
      await drain();
      expect(await read(file.path)).toBe('mientras tanto\n');
      expect((await listProposals(HUMAN_VIEWER)).find((item) => item.id === late.id)?.status).toBe('failed');

      const no = await createProposal(agent(), { action: 'create', vault: 'main', path: 'agentes/no.md', content: 'x' });
      await decideProposal(HUMAN_VIEWER, no.id, 'reject', person);
      await drain();
      expect(await present('agentes/no.md')).toBe(false);
    });

    it('owns what was approved for it, which stays private', async () => {
      const proposal = await createProposal(agent(), { action: 'create', vault: 'main', path: 'agentes/si.md', content: 'hola\n' });
      await decideProposal(HUMAN_VIEWER, proposal.id, 'approve', person);
      await drain();
      const file = await row('agentes/si.md');
      expect(file).toMatchObject({ visibility: 'private', authorAgentId: agentId });
      expect((await getFile(agent(), file.id)).content).toBe('hola\n');
    });

    it('works through MCP with the same limits', async () => {
      const actor = { agentId, agentName: 'Bot', agentStatus: 'active' as const, tokenId: 't', scopes: ['notes:read:own', 'notes:create'] };
      const search = await callTool(actor, 'search_vault_files', {});
      expect(JSON.parse(search.content[0].text as string).total).toBe(1);
      const made = await callTool(actor, 'propose_vault_change', { action: 'create', vault: 'main', path: 'agentes/mcp.md', content: 'x' });
      expect(made.isError).toBeFalsy();
      expect(await present('agentes/mcp.md')).toBe(false);
      const denied = await callTool({ ...actor, scopes: ['tasks:read'] }, 'search_vault_files', {});
      expect(denied.isError).toBe(true);
    });
  });
});
