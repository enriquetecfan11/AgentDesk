/**
 * What synchronisation decides. No database here: it works against a `Store`,
 * so the rules can be exercised on temporary directories.
 *
 * The rules that matter:
 * - Only linked notes take part, and a file takes part only with its id.
 * - Scanning imports outside changes; it never exports.
 * - Both sides changed: nothing is written until a person chooses.
 * - Nothing is removed, and nothing moves, unless a person asked for the move.
 */

import {
  hasMergeMarkers,
  ID_KEY,
  normalizeBody,
  readBody,
  readId,
  replaceBody,
  setFrontmatter,
  sha256,
  VERSION_KEY,
  type YamlValue,
} from './document';
import { checkFilePath, SyncError } from './paths';
import { VAULT_IDS, type FileContent, type Vault, type VaultId } from './vault';

export type EngineNote = {
  id: string;
  title: string;
  contentMd: string;
  status: string;
  revision: number;
  version: number;
  createdAt: string;
  category: string | null;
  tags: string[];
};

export type LinkState = 'synced' | 'conflict' | 'missing' | 'duplicate' | 'error';

export type Link = {
  noteId: string;
  vault: VaultId;
  path: string;
  /** Note version and file hash at the last synchronisation; 0 and '' if never. */
  syncedVersion: number;
  syncedHash: string;
  syncedAt: string | null;
  state: LinkState;
  message: string | null;
  /** The file as it was when the conflict was found. */
  externalHash: string | null;
  externalContent: string | null;
};

export type IndexedFile = {
  vault: VaultId;
  path: string;
  size: number;
  mtimeMs: number;
  ctimeMs: number;
  hash: string;
  noteId: string | null;
  invalidId: boolean;
};

export type LogEntry = {
  level: 'info' | 'error';
  action: string;
  message: string;
  noteId?: string | null;
  vault?: VaultId | null;
  path?: string | null;
};

export type Store = {
  getNote(id: string): Promise<EngineNote | null>;
  getLink(noteId: string): Promise<Link | null>;
  linkAt(vault: VaultId, path: string): Promise<Link | null>;
  listLinks(): Promise<Link[]>;
  saveLink(link: Link): Promise<void>;
  getIndex(): Promise<IndexedFile[]>;
  /** Replaces what is known about one vault. */
  saveIndex(vault: VaultId, files: IndexedFile[]): Promise<void>;
  /** A new version, pending review. Fails if the revision moved. */
  importVersion(noteId: string, expectedRevision: number, contentMd: string): Promise<EngineNote>;
  /** A new note, pending review, with this id. Returns it if it already exists. */
  createNote(id: string, title: string, contentMd: string): Promise<EngineNote>;
  log(entry: LogEntry): Promise<void>;
};

export type Deps = {
  store: Store;
  vaults: Record<VaultId, Vault>;
  /** A file written more recently than this may still be half written. */
  settleMs?: number;
  now?: () => number;
};

type Scan = { files: IndexedFile[]; available: Set<VaultId> };

const RACY_MS = 2_000;

/** The status a note needs to be written to each vault. */
const REQUIRED: Record<VaultId, string> = { main: 'approved', discarded: 'discarded' };

const where = (vault: VaultId, path: string) => `${vault === 'main' ? 'principal' : 'descartes'}: ${path}`;

/** Reads what changed in the vaults since the last look. */
export async function scanFiles({ store, vaults }: Deps): Promise<Scan> {
  const known = new Map((await store.getIndex()).map((file) => [`${file.vault}/${file.path}`, file]));
  const files: IndexedFile[] = [];
  const available = new Set<VaultId>();

  for (const vault of VAULT_IDS) {
    let stats;
    try {
      stats = await vaults[vault].walk();
    } catch (error) {
      await store.log({ level: 'error', action: 'scan', vault, message: (error as Error).message });
      // Keep what was known: an unmounted vault has not lost its files.
      files.push(...[...known.values()].filter((file) => file.vault === vault));
      continue;
    }

    const current: IndexedFile[] = [];
    for (const stat of stats) {
      const before = known.get(`${vault}/${stat.path}`);
      if (
        before &&
        before.size === stat.size &&
        before.mtimeMs === stat.mtimeMs &&
        before.ctimeMs === stat.ctimeMs
      ) {
        current.push(before);
        continue;
      }
      try {
        const content = await vaults[vault].read(stat.path);
        if (!content) continue;
        const { id, invalid } = readId(content.text);
        // Timestamps are coarse: a same-sized write right after this read could
        // leave them unchanged, so a fresh file is not trusted to the cache.
        const ctimeMs = Date.now() - stat.ctimeMs < RACY_MS ? 0 : stat.ctimeMs;
        current.push({ vault, ...stat, ctimeMs, hash: content.hash, noteId: id, invalidId: invalid });
      } catch (error) {
        // A name we would never write (a colon, say) is simply not ours.
        if (!(error instanceof SyncError)) throw error;
      }
    }

    available.add(vault);
    await store.saveIndex(vault, current);
    files.push(...current);
  }

  return { files, available };
}

/** A file in a vault's `trash/` is deleted: it no longer speaks for its note. */
const filesOf = (scan: Scan, noteId: string) =>
  scan.files.filter((file) => file.noteId === noteId && !file.path.startsWith('trash/'));

async function mark(
  { store }: Deps,
  link: Link,
  state: LinkState,
  message: string | null,
  extra: Partial<Link> = {},
): Promise<Link> {
  const next: Link = {
    ...link,
    externalHash: null,
    externalContent: null,
    ...extra,
    state,
    message,
  };
  const changed = state !== link.state || message !== link.message;
  await store.saveLink(next);
  if (changed && state !== 'synced') {
    await store.log({
      level: 'error',
      action: state,
      noteId: link.noteId,
      vault: next.vault,
      path: next.path,
      message: message ?? state,
    });
  }
  return next;
}

function synced(deps: Deps, link: Link, version: number, hash: string): Promise<Link> {
  return mark(deps, link, 'synced', null, {
    syncedVersion: version,
    syncedHash: hash,
    syncedAt: new Date((deps.now ?? Date.now)()).toISOString(),
  });
}

/** The file for a note: its own metadata kept, ours and the body updated. */
function render(base: string | null, note: EngineNote): string {
  const values: Record<string, YamlValue> = {
    [ID_KEY]: note.id,
    [VERSION_KEY]: note.version,
  };
  if (base === null) {
    values.title = note.title;
    if (note.category) values.category = note.category;
    if (note.tags.length > 0) values.tags = note.tags;
    values.created = note.createdAt.slice(0, 10);
  }
  return replaceBody(setFrontmatter(base ?? '', values), note.contentMd);
}

/**
 * Brings one link up to date with its file. Outside changes come in as a
 * version to review; `exportChanges` (an explicit request) also sends ours out.
 */
export async function reconcile(
  deps: Deps,
  scan: Scan,
  link: Link,
  { exportChanges = false } = {},
): Promise<'unsettled' | void> {
  const note = await deps.store.getNote(link.noteId);
  if (!note) return;
  // With one vault out of sight there is no telling where the file is.
  if (!scan.available.has(link.vault)) return;

  const matches = filesOf(scan, note.id);
  if (matches.length > 1) {
    const paths = matches.map((file) => where(file.vault, file.path)).join(' · ');
    await mark(deps, link, 'duplicate', `Varios archivos con el mismo agentdesk_id: ${paths}`);
    return;
  }

  const [found] = matches;
  if (!found) {
    await mark(deps, link, 'missing', 'El archivo ya no está o ha perdido su agentdesk_id');
    return;
  }
  if (found.vault !== link.vault) {
    await mark(
      deps,
      link,
      'missing',
      `El archivo aparece en otro vault (${where(found.vault, found.path)}): desvincula y vuelve a vincular`,
    );
    return;
  }

  let current = link;
  if (found.path !== link.path) {
    await deps.store.log({
      level: 'info',
      action: 'rename',
      noteId: note.id,
      vault: link.vault,
      path: found.path,
      message: `Renombrado desde ${link.path}`,
    });
    current = { ...link, path: found.path };
    // Saved now, so an early return below does not report it twice.
    await deps.store.saveLink(current);
  }

  if (found.hash === current.syncedHash) {
    if (
      exportChanges &&
      note.version !== current.syncedVersion &&
      note.status === REQUIRED[current.vault]
    ) {
      await exportNote(deps, scan, {
        noteId: note.id,
        vault: current.vault,
        path: current.path,
        expectedVersion: note.version,
        move: false,
      });
      return;
    }
    await mark(deps, current, 'synced', null);
    return;
  }

  const now = (deps.now ?? Date.now)();
  if (deps.settleMs && now - found.mtimeMs < deps.settleMs) return 'unsettled';

  const content = await deps.vaults[current.vault].read(current.path);
  if (!content) return;
  if (hasMergeMarkers(content.text)) {
    await mark(deps, current, 'error', 'El archivo tiene marcas de conflicto de Git sin resolver');
    return;
  }

  const body = readBody(content.text);
  if (body === normalizeBody(note.contentMd)) {
    // Same text on both sides: only metadata moved.
    await synced(deps, current, note.version, content.hash);
    return;
  }

  const putAway = note.status === 'archived' || note.status === 'discarded';
  if (note.version === current.syncedVersion && !putAway) {
    const next = await deps.store.importVersion(note.id, note.revision, body);
    await synced(deps, current, next.version, content.hash);
    await deps.store.log({
      level: 'info',
      action: 'import',
      noteId: note.id,
      vault: current.vault,
      path: current.path,
      message: `Cambio externo importado como v${next.version}, pendiente de revisión`,
    });
    return;
  }

  await mark(
    deps,
    current,
    'conflict',
    putAway
      ? 'El archivo cambió y la nota está archivada o descartada'
      : 'La nota y el archivo cambiaron desde la última sincronización',
    { externalHash: content.hash, externalContent: content.text },
  );
}

/** Looks at everything. One failing note does not stop the rest. */
export async function scanAll(deps: Deps): Promise<void> {
  const scan = await scanFiles(deps);
  for (const link of await deps.store.listLinks()) {
    try {
      await reconcile(deps, scan, link);
    } catch (error) {
      await deps.store.log({
        level: 'error',
        action: 'scan',
        noteId: link.noteId,
        message: (error as Error).message,
      });
    }
  }
}

export async function syncNote(deps: Deps, noteId: string): Promise<void> {
  const link = await deps.store.getLink(noteId);
  if (!link) throw new SyncError('La nota no está vinculada');
  const outcome = await reconcile(deps, await scanFiles(deps), link, { exportChanges: true });
  // A person asked: try again rather than report success having done nothing.
  if (outcome === 'unsettled') {
    throw new SyncError('El archivo se está escribiendo; se reintentará', 'unavailable');
  }
}

export type ExportRequest = {
  noteId: string;
  vault: VaultId;
  path: string;
  /** The version the person saw and authorised. */
  expectedVersion: number;
  /** Authorises removing the file the note has somewhere else. */
  move: boolean;
};

/** Writes a note to a vault. Safe to repeat after an interruption. */
export async function exportNote(deps: Deps, scan: Scan, request: ExportRequest): Promise<void> {
  const { store, vaults } = deps;
  const path = checkFilePath(request.path);
  const { vault } = request;
  const note = await store.getNote(request.noteId);
  if (!note) throw new SyncError('La nota ya no existe');
  if (note.version !== request.expectedVersion) {
    throw new SyncError('La nota cambió desde que se autorizó la exportación');
  }
  if (note.status !== REQUIRED[vault]) {
    throw new SyncError(
      vault === 'main'
        ? 'Al vault principal solo van notas aprobadas'
        : 'Al vault de descartes solo van notas descartadas',
    );
  }

  const link = await store.getLink(note.id);
  const owner = await store.linkAt(vault, path);
  if (owner && owner.noteId !== note.id) throw new SyncError('Esa ruta es de otra nota', 'exists');

  const atTarget = link !== null && link.vault === vault && link.path === path;
  const source = link && !atTarget ? link : null;
  if (source) {
    if (!request.move) {
      throw new SyncError(
        `La nota ya está en ${where(source.vault, source.path)}: confirma que quieres moverla`,
      );
    }
    if (!scan.available.has(source.vault)) {
      throw new SyncError(`El vault de origen no está disponible`, 'unavailable');
    }
  }

  const stray = filesOf(scan, note.id).filter(
    (file) =>
      !(file.vault === vault && file.path === path) &&
      !(source && file.vault === source.vault && file.path === source.path),
  );
  if (stray.length > 0) {
    throw new SyncError(
      `Hay otro archivo con el mismo agentdesk_id: ${stray.map((f) => where(f.vault, f.path)).join(' · ')}`,
    );
  }

  const original = source ? await vaults[source.vault].read(source.path) : null;
  if (source && original && original.hash !== source.syncedHash) {
    throw new SyncError('El archivo de origen cambió: sincroniza antes de moverlo', 'changed');
  }

  const existing = await vaults[vault].read(path);
  const ours = existing !== null && readId(existing.text).id === note.id;
  const base = original?.text ?? (ours ? existing!.text : null);
  const contents = render(base, note);

  if (!existing) {
    await vaults[vault].create(path, contents);
  } else if (existing.hash !== sha256(contents)) {
    if (!atTarget) throw new SyncError(`Ya existe «${path}» y no está vinculado a esta nota`, 'exists');
    if (existing.hash !== link.syncedHash) {
      await mark(deps, link, 'conflict', 'El archivo cambió antes de poder exportar', {
        externalHash: existing.hash,
        externalContent: existing.text,
      });
      throw new SyncError('El archivo cambió en el vault: resuelve el conflicto', 'changed');
    }
    await vaults[vault].overwrite(path, contents, existing.hash);
  }

  if (source && original) await vaults[source.vault].remove(source.path, original.hash);

  await synced(
    deps,
    {
      noteId: note.id,
      vault,
      path,
      syncedVersion: 0,
      syncedHash: '',
      syncedAt: null,
      state: 'synced',
      message: null,
      externalHash: null,
      externalContent: null,
    },
    note.version,
    sha256(contents),
  );
  await store.log({
    level: 'info',
    action: source ? 'move' : 'export',
    noteId: note.id,
    vault,
    path,
    message: source ? `Movida desde ${where(source.vault, source.path)}` : `Exportada la v${note.version}`,
  });
}

/** Adds the id to a file, keeping everything else. */
async function stamp(
  deps: Deps,
  vault: VaultId,
  path: string,
  content: FileContent,
  noteId: string,
): Promise<FileContent> {
  if (readId(content.text).id === noteId) return content;
  const text = setFrontmatter(content.text, { [ID_KEY]: noteId });
  await deps.vaults[vault].overwrite(path, text, content.hash);
  return { text, hash: sha256(text) };
}

async function fileToLink(
  deps: Deps,
  scan: Scan,
  vault: VaultId,
  path: string,
  noteId: string,
): Promise<FileContent> {
  if (await deps.store.getLink(noteId)) throw new SyncError('La nota ya está vinculada');
  if (await deps.store.linkAt(vault, path)) throw new SyncError('Ese archivo ya está vinculado');

  const content = await deps.vaults[vault].read(path);
  if (!content) throw new SyncError('El archivo no existe');
  const { id, invalid } = readId(content.text);
  if (invalid) throw new SyncError('El archivo tiene un agentdesk_id ilegible o repetido');
  if (id && id !== noteId && (await deps.store.getNote(id))) {
    throw new SyncError('El archivo pertenece a otra nota');
  }
  if (filesOf(scan, noteId).some((file) => file.vault !== vault || file.path !== path)) {
    throw new SyncError('Otro archivo ya tiene el agentdesk_id de esta nota');
  }
  return content;
}

const unsynced = (noteId: string, vault: VaultId, path: string): Link => ({
  noteId,
  vault,
  path,
  syncedVersion: 0,
  syncedHash: '',
  syncedAt: null,
  state: 'synced',
  message: null,
  externalHash: null,
  externalContent: null,
});

/**
 * Links an existing note with an existing file, at a person's request. Only the
 * id is written. If the texts differ the person chooses, as in any conflict.
 */
export async function linkNote(
  deps: Deps,
  request: { noteId: string; vault: VaultId; path: string },
): Promise<void> {
  const path = checkFilePath(request.path);
  const { noteId, vault } = request;
  const note = await deps.store.getNote(noteId);
  if (!note) throw new SyncError('La nota ya no existe');

  const content = await fileToLink(deps, await scanFiles(deps), vault, path, noteId);
  const stamped = await stamp(deps, vault, path, content, noteId);
  const link = unsynced(noteId, vault, path);

  if (readBody(stamped.text) === normalizeBody(note.contentMd)) {
    await synced(deps, link, note.version, stamped.hash);
  } else {
    await mark(deps, link, 'conflict', 'El archivo y la nota tienen textos distintos', {
      externalHash: stamped.hash,
      externalContent: stamped.text,
    });
  }
  await deps.store.log({
    level: 'info',
    action: 'link',
    noteId,
    vault,
    path,
    message: 'Vinculada manualmente',
  });
}

/** Creates a note from a file a person picked, and links them. */
export async function adoptFile(
  deps: Deps,
  request: { noteId: string; vault: VaultId; path: string },
): Promise<void> {
  const path = checkFilePath(request.path);
  const { noteId, vault } = request;
  const content = await fileToLink(deps, await scanFiles(deps), vault, path, noteId);
  if (hasMergeMarkers(content.text)) {
    throw new SyncError('El archivo tiene marcas de conflicto de Git sin resolver');
  }

  const title = path.split('/').at(-1)!.replace(/\.md$/i, '');
  const note = await deps.store.createNote(noteId, title, readBody(content.text));
  const stamped = await stamp(deps, vault, path, content, noteId);
  await synced(deps, unsynced(noteId, vault, path), note.version, stamped.hash);
  await deps.store.log({
    level: 'info',
    action: 'adopt',
    noteId,
    vault,
    path,
    message: 'Nota creada desde el archivo, pendiente de revisión',
  });
}

export type Resolution = {
  noteId: string;
  keep: 'agentdesk' | 'file';
  /** What the person was looking at when choosing. */
  expectedRevision: number;
  externalHash: string;
};

export async function resolveConflict(deps: Deps, request: Resolution): Promise<void> {
  const link = await deps.store.getLink(request.noteId);
  if (!link || link.state !== 'conflict') throw new SyncError('No hay ningún conflicto que resolver');
  const note = await deps.store.getNote(request.noteId);
  if (!note) throw new SyncError('La nota ya no existe');
  if (note.revision !== request.expectedRevision) {
    throw new SyncError('La nota cambió: vuelve a comparar', 'changed');
  }

  const content = await deps.vaults[link.vault].read(link.path);
  if (!content) throw new SyncError('El archivo ya no está');
  if (content.hash !== request.externalHash) {
    await mark(deps, link, 'conflict', link.message, {
      externalHash: content.hash,
      externalContent: content.text,
    });
    throw new SyncError('El archivo cambió: vuelve a comparar', 'changed');
  }

  if (request.keep === 'file') {
    const next = await deps.store.importVersion(note.id, note.revision, readBody(content.text));
    await synced(deps, link, next.version, content.hash);
  } else {
    if (note.status !== REQUIRED[link.vault]) {
      throw new SyncError(
        link.vault === 'main'
          ? 'Aprueba la nota antes de escribirla en el vault principal'
          : 'La nota debe estar descartada para escribirla en el vault de descartes',
      );
    }
    const contents = render(content.text, note);
    await deps.vaults[link.vault].overwrite(link.path, contents, content.hash);
    await synced(deps, link, note.version, sha256(contents));
  }

  await deps.store.log({
    level: 'info',
    action: 'resolve',
    noteId: note.id,
    vault: link.vault,
    path: link.path,
    message: request.keep === 'file' ? 'Se conservó el archivo' : 'Se conservó la nota de AgentDesk',
  });
}
