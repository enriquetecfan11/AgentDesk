import 'server-only';

/**
 * The file operations a person asked for or approved. Runs in the worker only.
 *
 * Each one is safe to repeat after an interruption, refuses when the file is
 * not the one the person was looking at, and never replaces or destroys
 * anything by accident: deleting moves to the vault's `trash/`.
 */
import { and, eq, isNull, or, sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { obsidianLinks, vaultBlobs, vaultFiles, vaultProposals } from '@/lib/db/schema';
import { reconcile, scanFiles, type Deps } from '@/lib/obsidian/engine';
import { sha256 } from '@/lib/obsidian/document';
import { checkEntryPath, checkFilePath, SyncError } from '@/lib/obsidian/paths';
import { writeLog } from '@/lib/obsidian/store';
import type { VaultId } from '@/lib/obsidian/vault';

import { forgetAccess, indexVaults, retire } from './indexer';
import { baseName, titleOf } from './meta';

export const TRASH = 'trash';
export const inTrash = (path: string) => path === TRASH || path.startsWith(`${TRASH}/`);

export type VaultJob = { actor: string; proposalId?: string; agentId?: string } & (
  | { op: 'create'; vault: VaultId; path: string; content: string }
  | { op: 'write'; vault: VaultId; path: string; content: string; baseHash: string }
  | { op: 'mkdir'; vault: VaultId; path: string }
  | { op: 'move'; vault: VaultId; path: string; to: string; baseHash?: string }
  | { op: 'delete'; vault: VaultId; path: string; baseHash?: string }
  | { op: 'blob'; fileId: string }
);

/** The rows of a path and, for a folder, of everything below it. */
const under = (column: typeof vaultFiles.path | typeof obsidianLinks.path, path: string) =>
  or(eq(column, path), sql`starts_with(${column}, ${`${path}/`})`)!;

/** Keeps identity, access and history across a move we made ourselves. */
async function movePaths(vault: VaultId, from: string, to: string): Promise<void> {
  const replace = (column: unknown) => sql`${to} || substr(${column}, char_length(${from}) + 1)`;
  await db
    .update(vaultFiles)
    .set({ path: replace(vaultFiles.path), updatedAt: new Date() })
    .where(and(eq(vaultFiles.vault, vault), under(vaultFiles.path, from), isNull(vaultFiles.deletedAt)));
  await db
    .update(vaultFiles)
    .set({ title: titleOf(to) })
    .where(and(eq(vaultFiles.vault, vault), eq(vaultFiles.path, to), eq(vaultFiles.kind, 'note')));
  await db
    .update(vaultFiles)
    .set({ title: baseName(to) })
    .where(and(eq(vaultFiles.vault, vault), eq(vaultFiles.path, to), sql`${vaultFiles.kind} <> 'note'`));
}

async function liveRows(vault: VaultId, path: string) {
  return db
    .select({ id: vaultFiles.id })
    .from(vaultFiles)
    .where(and(eq(vaultFiles.vault, vault), under(vaultFiles.path, path), isNull(vaultFiles.deletedAt)));
}

/** A synchronised note whose file is deleted stops being linked. */
async function unlinkDeleted(vault: VaultId, path: string, actor: string): Promise<void> {
  const links = await db
    .delete(obsidianLinks)
    .where(and(eq(obsidianLinks.vault, vault), under(obsidianLinks.path, path)))
    .returning();
  for (const link of links) {
    await writeLog({
      level: 'info',
      action: 'unlink',
      noteId: link.noteId,
      vault,
      path: link.path,
      message: `Desvinculada: ${actor} eliminó el archivo`,
    });
  }
}

/** A change made here reaches a synchronised note as any outside change does. */
async function reconcileLinked(deps: Deps, vault: VaultId, path: string): Promise<void> {
  const [link] = await db
    .select()
    .from(obsidianLinks)
    .where(and(eq(obsidianLinks.vault, vault), eq(obsidianLinks.path, path)));
  if (!link) return;
  await reconcile(
    { ...deps, settleMs: 0 },
    await scanFiles(deps),
    { ...link, syncedAt: link.syncedAt?.toISOString() ?? null },
  );
}

/** A free name in `trash/` that keeps the original folders. */
async function trashTarget(deps: Deps, vault: VaultId, path: string, folder: boolean) {
  const dot = folder ? -1 : baseName(path).lastIndexOf('.');
  const extension = dot > 0 ? baseName(path).slice(dot) : '';
  const stem = `${TRASH}/${path.slice(0, path.length - extension.length)}`;
  for (let attempt = 1; attempt < 1000; attempt += 1) {
    const candidate = `${stem}${attempt === 1 ? '' : ` ${attempt}`}${extension}`;
    if (!(await deps.vaults[vault].exists(candidate))) return candidate;
  }
  throw new SyncError('La papelera tiene demasiadas copias con ese nombre', 'exists');
}

/** Line endings and byte order mark of the file survive an edit in a browser. */
function preserveStyle(before: string, content: string): string {
  let next = content;
  if (before.includes('\r\n') && !next.includes('\r')) next = next.replace(/\n/g, '\r\n');
  if (before.startsWith('\uFEFF') && !next.startsWith('\uFEFF')) next = `\uFEFF${next}`;
  return next;
}

async function fileAt(deps: Deps, vault: VaultId, path: string, baseHash: string | undefined) {
  if (!baseHash && /\.md$/i.test(path)) {
    throw new SyncError('Falta el contenido que se estaba viendo: recarga', 'changed');
  }
  if (baseHash) {
    const current = await deps.vaults[vault].read(checkFilePath(path));
    if (current?.hash !== baseHash) {
      throw new SyncError(`«${path}» cambió en el vault: vuelve a abrirlo`, 'changed');
    }
  }
}

async function copyAttachment(deps: Deps, fileId: string): Promise<void> {
  const [row] = await db.select().from(vaultFiles).where(eq(vaultFiles.id, fileId));
  if (!row || row.deletedAt || row.kind !== 'attachment') {
    throw new SyncError('El adjunto ya no está');
  }
  const bytes = await deps.vaults[row.vault].readBytes(row.path);
  const values = {
    fileId,
    stamp: `${row.size}:${row.mtimeMs}`,
    dataBase64: bytes.toString('base64'),
  };
  await db.insert(vaultBlobs).values(values).onConflictDoUpdate({
    target: vaultBlobs.fileId,
    set: values,
  });
}

export async function runVaultJob(deps: Deps, job: VaultJob): Promise<void> {
  if (job.op === 'blob') return copyAttachment(deps, job.fileId);

  const vault = deps.vaults[job.vault];
  const authors = new Map<string, string>();
  let changed = job.path;

  switch (job.op) {
    case 'create': {
      const path = checkFilePath(job.path);
      const existing = await vault.read(path);
      if (existing && existing.hash !== sha256(job.content)) {
        throw new SyncError(`Ya existe «${path}»`, 'exists');
      }
      if (!existing) await vault.create(path, job.content);
      authors.set(`${job.vault}/${path}`, job.actor);
      break;
    }
    case 'write': {
      const path = checkFilePath(job.path);
      const current = await vault.read(path);
      if (!current) throw new SyncError(`«${path}» ya no está en el vault`, 'changed');
      const next = preserveStyle(current.text, job.content);
      // Already written: a retry after an interruption.
      if (current.hash !== sha256(next)) {
        if (current.hash !== job.baseHash) {
          throw new SyncError(`«${path}» cambió en el vault: hay un conflicto`, 'changed');
        }
        await vault.overwrite(path, next, current.hash);
      }
      authors.set(`${job.vault}/${path}`, job.actor);
      break;
    }
    case 'mkdir':
      if ((await vault.exists(job.path)) !== 'folder') await vault.makeDirectory(job.path);
      break;
    case 'move': {
      const from = checkEntryPath(job.path);
      const kind = await vault.exists(from);
      const to = kind === 'folder' ? checkEntryPath(job.to) : job.to;
      if (from === to) return;
      if (inTrash(to) && !inTrash(from)) throw new SyncError('Para eso está «Eliminar»');
      if (!kind) {
        if (!(await vault.exists(to))) throw new SyncError(`«${from}» ya no está`, 'changed');
      } else if (kind === 'file') {
        // A note stays a note and an attachment an attachment.
        if (/\.md$/i.test(from) !== /\.md$/i.test(to)) {
          throw new SyncError('No se puede cambiar la extensión .md', 'path');
        }
        await fileAt(deps, job.vault, from, job.baseHash);
        await vault.moveFile(from, to);
      } else {
        await vault.moveDirectory(from, to);
      }
      await movePaths(job.vault, from, to);
      await db
        .update(obsidianLinks)
        .set({ path: sql`${to} || substr(${obsidianLinks.path}, char_length(${from}) + 1)` })
        .where(and(eq(obsidianLinks.vault, job.vault), under(obsidianLinks.path, from)));
      changed = to;
      break;
    }
    case 'delete': {
      const path = checkEntryPath(job.path);
      if (path === TRASH) throw new SyncError('La papelera no se elimina: vacía su contenido');
      const kind = await vault.exists(path);
      // Already gone: a retry after an interruption.
      if (kind === 'file') await fileAt(deps, job.vault, path, job.baseHash);
      const rows = (await liveRows(job.vault, path)).map((row) => row.id);

      // The disk first: a refused deletion must leave links and access alone.
      let target: string | null = null;
      if (inTrash(path)) {
        await vault.destroy(path);
      } else if (kind) {
        target = await trashTarget(deps, job.vault, path, kind === 'folder');
        if (kind === 'file') await vault.moveFile(path, target);
        else await vault.moveDirectory(path, target);
      }
      await unlinkDeleted(job.vault, path, job.actor);
      await forgetAccess(rows);
      if (inTrash(path)) await retire(rows);
      else if (target) await movePaths(job.vault, path, target);
      break;
    }
  }

  await indexVaults(deps.vaults, authors);

  if (job.op === 'create' && job.agentId) {
    await db
      .update(vaultFiles)
      .set({ authorAgentId: job.agentId })
      .where(
        and(eq(vaultFiles.vault, job.vault), eq(vaultFiles.path, job.path), isNull(vaultFiles.deletedAt)),
      );
  }
  if (job.proposalId) {
    await db
      .update(vaultProposals)
      .set({ status: 'applied', message: null })
      .where(eq(vaultProposals.id, job.proposalId));
  }
  if (job.op !== 'mkdir' && job.op !== 'delete') await reconcileLinked(deps, job.vault, changed);
}
