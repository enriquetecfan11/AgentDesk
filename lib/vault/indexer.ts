import 'server-only';

/**
 * Keeps `vault_files` equal to what is on disk. Runs in the worker only.
 *
 * Incremental: a file is read again only when its size or times change. Nothing
 * is ever written to a vault from here.
 */
import { and, desc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { vaultBlobs, vaultFiles, vaultShares, vaultVersions } from '@/lib/db/schema';
import { VAULT_IDS, type EntryStat, type Vault, type VaultId } from '@/lib/obsidian/vault';

import { baseName, linkKeys, tagsOfContent, titleOf } from './meta';

export type Vaults = Record<VaultId, Vault>;

/** Timestamps are coarse: a file this fresh is read again next time. */
const RACY_MS = 2_000;

const COLUMNS = {
  id: vaultFiles.id,
  vault: vaultFiles.vault,
  path: vaultFiles.path,
  kind: vaultFiles.kind,
  size: vaultFiles.size,
  mtimeMs: vaultFiles.mtimeMs,
  ctimeMs: vaultFiles.ctimeMs,
  hash: vaultFiles.hash,
  problem: vaultFiles.problem,
};

type Row = Pick<typeof vaultFiles.$inferSelect, keyof typeof COLUMNS>;

type Read = { content: string; hash: string; problem: string | null };

async function readEntry(vault: Vault, entry: EntryStat): Promise<Read | null> {
  if (entry.kind !== 'note') return { content: '', hash: '', problem: null };
  try {
    const file = await vault.read(entry.path);
    if (!file) return null;
    // PostgreSQL cannot hold a null byte.
    if (file.text.includes('\u0000')) {
      return { content: '', hash: file.hash, problem: 'Contiene bytes nulos' };
    }
    return { content: file.text, hash: file.hash, problem: null };
  } catch (error) {
    return { content: '', hash: '', problem: (error as Error).message };
  }
}

function columns(vault: VaultId, entry: EntryStat, read: Read) {
  const note = entry.kind === 'note';
  return {
    vault,
    path: entry.path,
    kind: entry.kind,
    size: Math.min(entry.size, 2_147_483_647),
    mtimeMs: entry.mtimeMs,
    ctimeMs: Date.now() - entry.ctimeMs < RACY_MS && entry.kind !== 'folder' ? 0 : entry.ctimeMs,
    hash: read.hash,
    title: note ? titleOf(entry.path) : baseName(entry.path),
    content: read.content,
    tags: note ? tagsOfContent(read.content) : [],
    linkTargets: note ? linkKeys(entry.path, read.content) : [],
    problem: read.problem,
    deletedAt: null,
  };
}

/** Records a content in the history unless it is already the latest one. */
export async function keepVersion(
  fileId: string,
  path: string,
  content: string,
  hash: string,
  author: string,
): Promise<void> {
  const [last] = await db
    .select({ number: vaultVersions.number, hash: vaultVersions.hash })
    .from(vaultVersions)
    .where(eq(vaultVersions.fileId, fileId))
    .orderBy(desc(vaultVersions.number))
    .limit(1);
  if (last?.hash === hash) return;
  await db
    .insert(vaultVersions)
    .values({ fileId, number: (last?.number ?? 0) + 1, path, content, hash, author });
}

/**
 * A row for one entry. A content PostgreSQL cannot index is stored as a problem
 * rather than stopping the scan.
 */
async function save(
  id: string | null,
  values: ReturnType<typeof columns>,
  author: string,
): Promise<void> {
  const write = async (data: typeof values) => {
    if (id) {
      await db
        .update(vaultFiles)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(vaultFiles.id, id));
      return id;
    }
    const [row] = await db.insert(vaultFiles).values(data).returning({ id: vaultFiles.id });
    return row.id;
  };

  let fileId: string;
  let data = values;
  try {
    fileId = await write(data);
  } catch (error) {
    console.error('[vault] no se pudo indexar', values.vault, values.path, error);
    data = { ...values, content: '', tags: [], linkTargets: [], problem: 'No se pudo indexar' };
    fileId = await write(data);
  }
  if (data.kind === 'note' && !data.problem) {
    await keepVersion(fileId, data.path, data.content, data.hash, author);
  }
}

/** Matches a new entry with a vanished row that is evidently the same file. */
function renamedFrom(entry: EntryStat, read: Read, gone: Row[]): Row | null {
  if (entry.size === 0 || entry.kind === 'folder') return null;
  const same = gone.filter((row) =>
    entry.kind === 'note'
      ? row.kind === 'note' && read.hash !== '' && row.hash === read.hash
      : row.kind === 'attachment' && row.size === entry.size && row.mtimeMs === entry.mtimeMs,
  );
  if (same.length === 1) return same[0];
  const named = same.filter((row) => baseName(row.path) === baseName(entry.path));
  return named.length === 1 ? named[0] : null;
}

export type IndexResult = {
  available: Set<VaultId>;
  added: number;
  changed: number;
  renamed: number;
  removed: number;
};

export async function indexVaults(
  vaults: Vaults,
  /** Who to credit for the content now at `vault/path`; otherwise 'external'. */
  authors: ReadonlyMap<string, string> = new Map(),
): Promise<IndexResult> {
  const result: IndexResult = { available: new Set(), added: 0, changed: 0, renamed: 0, removed: 0 };
  const known = await db.select(COLUMNS).from(vaultFiles).where(isNull(vaultFiles.deletedAt));
  const byPath = new Map(known.map((row) => [`${row.vault}/${row.path}`, row]));
  const seen = new Set<string>();
  const fresh: { vault: VaultId; entry: EntryStat }[] = [];
  const author = (vault: VaultId, path: string) => authors.get(`${vault}/${path}`) ?? 'external';

  for (const vault of VAULT_IDS) {
    let entries: EntryStat[];
    try {
      entries = await vaults[vault].walkAll();
    } catch {
      // Unmounted or unreadable: it has not lost its files.
      continue;
    }
    result.available.add(vault);

    for (const entry of entries) {
      const before = byPath.get(`${vault}/${entry.path}`);
      if (!before || before.kind !== entry.kind) {
        fresh.push({ vault, entry });
        continue;
      }
      seen.add(before.id);
      if (
        entry.kind === 'folder' ||
        (before.size === entry.size &&
          before.mtimeMs === entry.mtimeMs &&
          before.ctimeMs === entry.ctimeMs)
      ) {
        continue;
      }
      const read = await readEntry(vaults[vault], entry);
      if (!read) continue;
      await save(before.id, columns(vault, entry, read), author(vault, entry.path));
      if (read.hash !== before.hash) result.changed += 1;
    }
  }

  let gone = known.filter((row) => !seen.has(row.id) && result.available.has(row.vault));

  for (const { vault, entry } of fresh) {
    const read = await readEntry(vaults[vault], entry);
    if (!read) continue;
    const values = columns(vault, entry, read);
    // The row the old path left must go first: the live path is unique.
    const stale = gone.find((row) => row.vault === vault && row.path === entry.path);
    if (stale) {
      await retire([stale.id]);
      gone = gone.filter((row) => row !== stale);
    }

    const moved = renamedFrom(entry, read, gone);
    if (moved) {
      gone = gone.filter((row) => row !== moved);
      await save(moved.id, values, author(vault, entry.path));
      result.renamed += 1;
      continue;
    }

    const [removed] = await db
      .select({ id: vaultFiles.id, hash: vaultFiles.hash, kind: vaultFiles.kind })
      .from(vaultFiles)
      .where(
        and(
          eq(vaultFiles.vault, vault),
          eq(vaultFiles.path, entry.path),
          isNotNull(vaultFiles.deletedAt),
        ),
      )
      .orderBy(desc(vaultFiles.deletedAt))
      .limit(1);

    if (removed && removed.kind === entry.kind) {
      // Back where it was. Access survives only with the very same content.
      if (removed.hash !== read.hash) await forgetAccess([removed.id]);
      await save(removed.id, values, author(vault, entry.path));
    } else {
      await save(null, values, author(vault, entry.path));
    }
    result.added += 1;
  }

  await retire(gone.map((row) => row.id));
  result.removed = gone.length;
  return result;
}

export async function forgetAccess(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await db.delete(vaultShares).where(inArray(vaultShares.fileId, ids));
  await db
    .update(vaultFiles)
    .set({ visibility: 'private', authorAgentId: null })
    .where(inArray(vaultFiles.id, ids));
}

/** Marks rows whose file is gone. Their history stays. */
export async function retire(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await db.delete(vaultBlobs).where(inArray(vaultBlobs.fileId, ids));
  await db.update(vaultFiles).set({ deletedAt: new Date() }).where(inArray(vaultFiles.id, ids));
}

