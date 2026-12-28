/** The vault layer and the sync rules, on temporary directories. */
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  adoptFile,
  exportNote,
  linkNote,
  resolveConflict,
  scanAll,
  scanFiles,
  syncNote,
  type Deps,
  type EngineNote,
  type IndexedFile,
  type Link,
  type LogEntry,
  type Store,
} from './engine';
import { Vault, type VaultId } from './vault';

function memoryStore() {
  const notes = new Map<string, EngineNote>();
  const links = new Map<string, Link>();
  const logs: LogEntry[] = [];
  let index: IndexedFile[] = [];

  const add = (id: string, patch: Partial<EngineNote> = {}) => {
    const note: EngineNote = {
      id,
      title: 'Nota',
      contentMd: 'original',
      status: 'approved',
      revision: 1,
      version: 1,
      createdAt: '2027-01-01T00:00:00.000Z',
      category: null,
      tags: [],
      ...patch,
    };
    notes.set(id, note);
    return note;
  };

  const store: Store = {
    getNote: async (id) => notes.get(id) ?? null,
    getLink: async (id) => links.get(id) ?? null,
    linkAt: async (vault, file) =>
      [...links.values()].find(
        (link) => link.vault === vault && link.path.toLowerCase() === file.toLowerCase(),
      ) ?? null,
    listLinks: async () => [...links.values()],
    saveLink: async (link) => void links.set(link.noteId, link),
    getIndex: async () => index,
    saveIndex: async (vault, files) => {
      index = [...index.filter((file) => file.vault !== vault), ...files];
    },
    importVersion: async (id, revision, contentMd) => {
      const note = notes.get(id)!;
      if (note.revision !== revision) throw new Error('revision');
      return add(id, {
        ...note,
        contentMd,
        status: 'pending_review',
        version: note.version + 1,
        revision: revision + 1,
      });
    },
    createNote: async (id, title, contentMd) =>
      notes.get(id) ?? add(id, { title, contentMd, status: 'pending_review' }),
    log: async (entry) => void logs.push(entry),
  };

  return { store, notes, links, logs, add };
}

let directory: string;
let memory: ReturnType<typeof memoryStore>;
let deps: Deps;
let id: string;

const file = (vault: VaultId, name: string) => path.join(directory, vault, name);
const read = (vault: VaultId, name: string) => readFile(file(vault, name), 'utf8');
const edit = async (vault: VaultId, name: string, from: string, to: string) =>
  writeFile(file(vault, name), (await read(vault, name)).replace(from, to));

const exportTo = async (vault: VaultId, target: string, move = false) =>
  exportNote(deps, await scanFiles(deps), {
    noteId: id,
    vault,
    path: target,
    expectedVersion: memory.notes.get(id)!.version,
    move,
  });

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'agentdesk-vault-'));
  await mkdir(path.join(directory, 'main'));
  await mkdir(path.join(directory, 'discarded'));
  memory = memoryStore();
  deps = {
    store: memory.store,
    vaults: {
      main: new Vault('main', path.join(directory, 'main')),
      discarded: new Vault('discarded', path.join(directory, 'discarded')),
    },
    settleMs: 0,
  };
  id = randomUUID();
  memory.add(id);
});

afterEach(() => rm(directory, { recursive: true, force: true }));

describe('export', () => {
  it('writes once, and repeating it is harmless', async () => {
    await exportTo('main', 'A/Nota.md');
    const first = await read('main', 'A/Nota.md');
    await exportTo('main', 'A/Nota.md');
    expect(await read('main', 'A/Nota.md')).toBe(first);
    expect(first).toContain(`agentdesk_id: "${id}"`);
    expect(memory.links.get(id)).toMatchObject({ state: 'synced', syncedVersion: 1 });
  });

  it('requires approval for the main vault', async () => {
    memory.add(id, { status: 'draft' });
    await expect(exportTo('main', 'Nota.md')).rejects.toThrow('aprobadas');
  });

  it('never overwrites an unlinked file or one that differs only in case', async () => {
    await writeFile(file('main', 'Nota.md'), 'ajena');
    await expect(exportTo('main', 'Nota.md')).rejects.toThrow();
    await expect(exportTo('main', 'nota.md')).rejects.toThrow();
    expect(await read('main', 'Nota.md')).toBe('ajena');
  });

  it('does not follow symbolic links', async () => {
    await symlink(path.join(directory, 'discarded'), file('main', 'enlace'));
    await expect(exportTo('main', 'enlace/Nota.md')).rejects.toThrow('enlaces');
  });

  it('does not overwrite an outside change', async () => {
    await exportTo('main', 'Nota.md');
    await edit('main', 'Nota.md', 'original', 'de fuera');
    memory.add(id, { contentMd: 'de dentro', version: 2 });
    await expect(exportTo('main', 'Nota.md')).rejects.toThrow('cambió');
    expect(await read('main', 'Nota.md')).toContain('de fuera');
    expect(memory.links.get(id)?.state).toBe('conflict');
  });

  it('moves between vaults only when authorised', async () => {
    await exportTo('main', 'Nota.md');
    memory.add(id, { status: 'discarded' });
    await expect(exportTo('discarded', 'Nota.md')).rejects.toThrow('moverla');
    await exportTo('discarded', 'Nota.md', true);
    expect(await read('discarded', 'Nota.md')).toContain('original');
    await expect(read('main', 'Nota.md')).rejects.toThrow();
  });
});

describe('scan', () => {
  beforeEach(() => exportTo('main', 'Nota.md'));

  it('ignores files that are not linked', async () => {
    await writeFile(file('main', 'Otra.md'), 'sin vincular');
    await scanAll(deps);
    expect(memory.notes.size).toBe(1);
    expect(await read('main', 'Otra.md')).toBe('sin vincular');
  });

  it('imports an outside change as a version pending review', async () => {
    await edit('main', 'Nota.md', 'original', 'de fuera');
    await scanAll(deps);
    expect(memory.notes.get(id)).toMatchObject({
      contentMd: 'de fuera',
      version: 2,
      status: 'pending_review',
    });
    expect(memory.links.get(id)).toMatchObject({ state: 'synced', syncedVersion: 2 });
  });

  it('follows a rename', async () => {
    await rename(file('main', 'Nota.md'), file('main', 'Renombrada.md'));
    await scanAll(deps);
    expect(memory.links.get(id)).toMatchObject({ state: 'synced', path: 'Renombrada.md' });
  });

  it('reports duplicated ids and missing files without touching anything', async () => {
    await writeFile(file('main', 'Copia.md'), await read('main', 'Nota.md'));
    await scanAll(deps);
    expect(memory.links.get(id)?.state).toBe('duplicate');

    await rm(file('main', 'Copia.md'));
    await rm(file('main', 'Nota.md'));
    await scanAll(deps);
    expect(memory.links.get(id)?.state).toBe('missing');
    expect(memory.notes.get(id)?.version).toBe(1);
  });

  it('does not report files as missing when the vault is unavailable', async () => {
    await rm(path.join(directory, 'main'), { recursive: true });
    await scanAll(deps);
    expect(memory.links.get(id)?.state).toBe('synced');
  });

  it('waits for a file still being written, and says so when asked to sync', async () => {
    deps.settleMs = 60_000;
    await edit('main', 'Nota.md', 'original', 'a medias');
    await scanAll(deps);
    expect(memory.notes.get(id)?.version).toBe(1);
    await expect(syncNote(deps, id)).rejects.toThrow('escribiendo');
  });

  it('notices a same-sized change made right after a scan', async () => {
    await scanAll(deps);
    await edit('main', 'Nota.md', 'original', 'ORIGINAL');
    await scanAll(deps);
    expect(memory.notes.get(id)?.contentMd).toBe('ORIGINAL');
  });

  it('does not export on its own, but does on request', async () => {
    memory.add(id, { contentMd: 'aprobada después', version: 2 });
    await scanAll(deps);
    expect(await read('main', 'Nota.md')).toContain('original');
    await syncNote(deps, id);
    expect(await read('main', 'Nota.md')).toContain('aprobada después');
  });
});

describe('conflicts', () => {
  beforeEach(async () => {
    await exportTo('main', 'Nota.md');
    await edit('main', 'Nota.md', 'original', 'de fuera');
    memory.add(id, { contentMd: 'de dentro', version: 2, revision: 2 });
    await scanAll(deps);
  });

  const resolve = (keep: 'agentdesk' | 'file') =>
    resolveConflict(deps, {
      noteId: id,
      keep,
      expectedRevision: 2,
      externalHash: memory.links.get(id)!.externalHash!,
    });

  it('waits for a person', async () => {
    expect(memory.links.get(id)?.state).toBe('conflict');
    expect(memory.notes.get(id)?.contentMd).toBe('de dentro');
    expect(await read('main', 'Nota.md')).toContain('de fuera');
  });

  it('can keep the note', async () => {
    await resolve('agentdesk');
    expect(await read('main', 'Nota.md')).toContain('de dentro');
    expect(memory.links.get(id)?.state).toBe('synced');
  });

  it('can keep the file, pending review', async () => {
    await resolve('file');
    expect(memory.notes.get(id)).toMatchObject({ contentMd: 'de fuera', status: 'pending_review' });
  });

  it('refuses a decision about a file that changed again', async () => {
    const stale = memory.links.get(id)!.externalHash!;
    await edit('main', 'Nota.md', 'de fuera', 'otra vez');
    await expect(
      resolveConflict(deps, { noteId: id, keep: 'agentdesk', expectedRevision: 2, externalHash: stale }),
    ).rejects.toThrow('compara');
    expect(await read('main', 'Nota.md')).toContain('otra vez');
  });
});

describe('manual linking', () => {
  it('adds only the id to an existing file', async () => {
    await writeFile(file('main', 'Vieja.md'), '---\npropia: 1\n---\noriginal\n');
    await linkNote(deps, { noteId: id, vault: 'main', path: 'Vieja.md' });
    expect(await read('main', 'Vieja.md')).toBe(
      `---\npropia: 1\nagentdesk_id: "${id}"\n---\noriginal\n`,
    );
    expect(memory.links.get(id)?.state).toBe('synced');
  });

  it('creates a pending note from a chosen file', async () => {
    const fresh = randomUUID();
    await writeFile(file('main', 'Idea.md'), 'una idea\n');
    await adoptFile(deps, { noteId: fresh, vault: 'main', path: 'Idea.md' });
    expect(memory.notes.get(fresh)).toMatchObject({ title: 'Idea', status: 'pending_review' });
    expect(await read('main', 'Idea.md')).toContain(fresh);
  });
});
