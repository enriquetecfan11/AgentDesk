import 'server-only';

/**
 * The web and agent side of the vaults. It never touches a file: it reads the
 * worker's index and queues what a person asked for or approved.
 *
 * Access follows the note permissions. A file is private until a person shares
 * it; `read:own` covers what an agent created through an approved proposal.
 * Agents propose creating and editing; they never move or delete.
 */
import { createHash } from 'node:crypto';

import { and, arrayOverlaps, asc, desc, eq, exists, inArray, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import {
  agents,
  notes,
  obsidianJobs,
  obsidianLinks,
  obsidianSettings,
  vaultBlobs,
  vaultFiles,
  vaultProposals,
  vaultShares,
  vaultVersions,
} from '@/lib/db/schema';
import { logActivity, type ActivityActor } from '@/lib/domain/activity';
import { conflict, DomainError, forbidden, invalid } from '@/lib/domain/errors';
import { requireHuman, requireNotePermission, type NoteViewer } from '@/lib/domain/note-access';
import { mayWrite } from '@/lib/notes/lifecycle';
import { prefixQuery, snippet } from '@/lib/notes/search';
import { checkEntryPath, checkFilePath, SyncError } from '@/lib/obsidian/paths';
import { enqueue } from '@/lib/obsidian/queue';
import type { VaultId } from '@/lib/obsidian/types';
import { frontmatterOf, keysFor, linksOfContent, resolveTarget } from '@/lib/vault/meta';
import type {
  VaultAccessInput,
  VaultOperation,
  VaultProposalInput,
  VaultSearchInput,
} from '@/lib/vault/schemas';
import type {
  VaultEntryDTO,
  VaultFileDTO,
  VaultJobDTO,
  VaultProposalDTO,
  VaultVersionDTO,
} from '@/lib/vault/types';

export type VaultPerson = { id: string; name: string };

const MAX_PENDING_PER_AGENT = 50;
const BLOB_WAIT_MS = 15_000;

const notFound = () => new DomainError('No existe el archivo', 404, 'not_found');

function safely<T>(check: () => T): T {
  try {
    return check();
  } catch (error) {
    if (error instanceof SyncError) throw invalid(error.message);
    throw error;
  }
}

async function assertEnabled() {
  const [row] = await db.select({ enabled: obsidianSettings.enabled }).from(obsidianSettings);
  if (!row?.enabled) throw conflict('La integración con Obsidian está desactivada');
}

/** SQL condition on `vault_files` for what the viewer may read. */
export function readableFiles(viewer: NoteViewer): SQL | undefined {
  if (viewer.type === 'human' || viewer.scopes.includes('notes:read:all')) return undefined;

  const grants: (SQL | undefined)[] = [];
  if (viewer.scopes.includes('notes:read:own')) {
    grants.push(eq(vaultFiles.authorAgentId, viewer.agentId));
  }
  if (viewer.scopes.includes('notes:read:shared')) {
    const listed = db
      .select({ one: sql`1` })
      .from(vaultShares)
      .where(and(eq(vaultShares.fileId, vaultFiles.id), eq(vaultShares.agentId, viewer.agentId)));
    grants.push(
      eq(vaultFiles.visibility, 'workspace'),
      and(eq(vaultFiles.visibility, 'shared'), exists(listed)),
    );
  }
  return grants.length > 0 ? or(...grants) : sql`false`;
}

const live = isNull(vaultFiles.deletedAt);

const ENTRY = {
  id: vaultFiles.id,
  vault: vaultFiles.vault,
  path: vaultFiles.path,
  kind: vaultFiles.kind,
  title: vaultFiles.title,
  size: vaultFiles.size,
  tags: vaultFiles.tags,
  problem: vaultFiles.problem,
  visibility: vaultFiles.visibility,
  updatedAt: vaultFiles.updatedAt,
};

type EntryRow = Pick<typeof vaultFiles.$inferSelect, keyof typeof ENTRY>;

const toEntry = (row: EntryRow): VaultEntryDTO => ({
  ...row,
  updatedAt: row.updatedAt.toISOString(),
});

/** Everything in both vaults, for the explorer. No contents. */
export async function listEntries(viewer: NoteViewer): Promise<VaultEntryDTO[]> {
  requireHuman(viewer, 'explorar los vaults completos');
  const rows = await db
    .select(ENTRY)
    .from(vaultFiles)
    .where(live)
    .orderBy(asc(vaultFiles.vault), asc(vaultFiles.path));
  return rows.map(toEntry);
}

const vector = sql`note_search_vector(${vaultFiles.title}, ${vaultFiles.content})`;

function searchQuery(text: string): SQL {
  const stemmed = sql`websearch_to_tsquery('pg_catalog.spanish', note_fold(${text}))`;
  const exact = sql`websearch_to_tsquery('pg_catalog.simple', note_fold(${text}))`;
  const prefix = prefixQuery(text);
  return prefix
    ? sql`(${stemmed} || ${exact} || to_tsquery('pg_catalog.simple', ${prefix}))`
    : sql`(${stemmed} || ${exact})`;
}

export async function searchFiles(viewer: NoteViewer, input: VaultSearchInput) {
  const where = and(
    live,
    eq(vaultFiles.kind, 'note'),
    // Before search, count and paging, so hidden files never show in any.
    readableFiles(viewer),
    input.vault ? eq(vaultFiles.vault, input.vault) : undefined,
    input.tag ? arrayOverlaps(vaultFiles.tags, [input.tag.replace(/^#/, '').toLowerCase()]) : undefined,
    input.q ? sql`${vector} @@ ${searchQuery(input.q)}` : undefined,
  );
  const [rows, [count]] = await Promise.all([
    db
      .select({ ...ENTRY, content: vaultFiles.content })
      .from(vaultFiles)
      .where(where)
      .orderBy(
        ...(input.q ? [desc(sql`ts_rank(${vector}, ${searchQuery(input.q)})`)] : []),
        desc(vaultFiles.updatedAt),
        asc(vaultFiles.id),
      )
      .limit(input.limit)
      .offset(input.offset),
    db.select({ value: sql<number>`count(*)`.mapWith(Number) }).from(vaultFiles).where(where),
  ]);

  return {
    files: rows.map(({ content, ...row }) => ({
      ...toEntry(row),
      excerpt: snippet(frontmatterOf(content).body, input.q ?? ''),
    })),
    total: count.value,
    nextOffset: input.offset + rows.length < count.value ? input.offset + rows.length : null,
  };
}

async function readableFile(viewer: NoteViewer, id: string) {
  const [row] = await db
    .select()
    .from(vaultFiles)
    .where(and(eq(vaultFiles.id, id), live, readableFiles(viewer)))
    .limit(1);
  if (!row || row.kind === 'folder') throw notFound();
  return row;
}

export async function getFile(viewer: NoteViewer, id: string): Promise<VaultFileDTO> {
  const row = await readableFile(viewer, id);

  // Links resolve among what the viewer can read, within the same vault.
  const targets = await db
    .select({ id: vaultFiles.id, path: vaultFiles.path, kind: vaultFiles.kind })
    .from(vaultFiles)
    .where(and(live, eq(vaultFiles.vault, row.vault), sql`${vaultFiles.kind} <> 'folder'`, readableFiles(viewer)));

  const links = linksOfContent(row.content).map((target) => {
    const found = resolveTarget(row.path, target, targets);
    return { target, id: found?.id ?? null, kind: found?.kind ?? null };
  });

  const candidates = await db
    .select({
      id: vaultFiles.id,
      path: vaultFiles.path,
      title: vaultFiles.title,
      linkTargets: vaultFiles.linkTargets,
    })
    .from(vaultFiles)
    .where(
      and(
        live,
        eq(vaultFiles.vault, row.vault),
        arrayOverlaps(vaultFiles.linkTargets, keysFor(row.path)),
        readableFiles(viewer),
      ),
    )
    .orderBy(asc(vaultFiles.path));
  const backlinks = candidates
    .filter(
      (from) =>
        from.id !== row.id &&
        from.linkTargets.some((key) => resolveTarget(from.path, key, targets)?.id === row.id),
    )
    .map(({ id, path, title }) => ({ id, path, title }));

  const human = viewer.type === 'human';
  const [linked] = human
    ? await db
        .select({ noteId: obsidianLinks.noteId, title: notes.title, state: obsidianLinks.state })
        .from(obsidianLinks)
        .innerJoin(notes, eq(notes.id, obsidianLinks.noteId))
        .where(and(eq(obsidianLinks.vault, row.vault), eq(obsidianLinks.path, row.path)))
    : [];
  const shares = human
    ? await db
        .select({ agentId: vaultShares.agentId, canWrite: vaultShares.canWrite })
        .from(vaultShares)
        .where(eq(vaultShares.fileId, row.id))
    : [];

  return {
    ...toEntry(row),
    content: row.content,
    hash: row.hash,
    frontmatter: frontmatterOf(row.content).data,
    links,
    backlinks,
    note: linked ?? null,
    shares,
  };
}

export async function setAccess(
  viewer: NoteViewer,
  id: string,
  input: VaultAccessInput,
  actor: ActivityActor,
): Promise<void> {
  requireHuman(viewer, 'cambiar permisos');
  const row = await readableFile(viewer, id);
  const shares = input.visibility === 'shared' ? input.shares : [];
  if (shares.length > 0) {
    const known = await db
      .select({ id: agents.id })
      .from(agents)
      .where(inArray(agents.id, shares.map((share) => share.agentId)));
    if (known.length !== new Set(shares.map((share) => share.agentId)).size) {
      throw invalid('Alguno de los agentes ya no existe');
    }
  }
  await db.transaction(async (tx) => {
    await tx.update(vaultFiles).set({ visibility: input.visibility }).where(eq(vaultFiles.id, id));
    await tx.delete(vaultShares).where(eq(vaultShares.fileId, id));
    if (shares.length > 0) {
      await tx.insert(vaultShares).values(shares.map((share) => ({ fileId: id, ...share })));
    }
  });
  await logActivity({
    actor,
    action: 'vault.access',
    entityType: 'vault_file',
    entityId: id,
    meta: { title: row.path, visibility: input.visibility },
  });
}

/** History of a file, deleted or not. A person only: it holds old contents. */
export async function listVersions(viewer: NoteViewer, id: string): Promise<VaultVersionDTO[]> {
  requireHuman(viewer, 'ver el historial de un vault');
  const rows = await db
    .select()
    .from(vaultVersions)
    .where(eq(vaultVersions.fileId, id))
    .orderBy(desc(vaultVersions.number))
    .limit(100);
  return rows.map(({ number, path, content, hash, author, createdAt }) => ({
    number,
    path,
    content,
    hash,
    author,
    createdAt: createdAt.toISOString(),
  }));
}

/** Files that are gone from disk and still have history. */
export async function listDeleted(viewer: NoteViewer) {
  requireHuman(viewer, 'ver los archivos eliminados');
  const rows = await db
    .select({ id: vaultFiles.id, vault: vaultFiles.vault, path: vaultFiles.path, deletedAt: vaultFiles.deletedAt })
    .from(vaultFiles)
    .where(and(isNotNull(vaultFiles.deletedAt), eq(vaultFiles.kind, 'note')))
    .orderBy(desc(vaultFiles.deletedAt))
    .limit(100);
  return rows.map((row) => ({ ...row, deletedAt: row.deletedAt!.toISOString() }));
}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

const digest = (text: string) => createHash('sha256').update(text).digest('hex');

async function queue(payload: Record<string, unknown>, by: string): Promise<string> {
  // The text itself would not fit in the index that dedupes jobs.
  const { content, ...rest } = payload;
  return enqueue('vault', null, payload, by, {
    ...rest,
    ...(typeof content === 'string' ? { content: digest(content) } : {}),
  });
}

/** A person's file operation. Deleting arrives here already confirmed. */
export async function requestOperation(
  viewer: NoteViewer,
  input: VaultOperation,
  person: VaultPerson,
): Promise<string> {
  requireHuman(viewer, 'modificar archivos sin aprobación');
  await assertEnabled();

  const fileOnly = input.op === 'create' || input.op === 'write';
  const path = safely(() => (fileOnly ? checkFilePath : checkEntryPath)(input.path));
  if (input.op === 'move') safely(() => checkEntryPath(input.to));

  const jobId = await queue({ ...input, path, actor: person.name }, person.name);
  await logActivity({
    actor: { type: 'human', id: person.id, name: person.name },
    action: `vault.${input.op}`,
    entityType: 'vault_file',
    meta: { title: path, vault: input.vault, ...(input.op === 'move' ? { to: input.to } : {}) },
  });
  return jobId;
}

export async function getJob(viewer: NoteViewer, id: string): Promise<VaultJobDTO> {
  requireHuman(viewer, 'ver la cola');
  const [row] = await db.select().from(obsidianJobs).where(eq(obsidianJobs.id, id));
  if (!row || row.type !== 'vault') throw new DomainError('No existe el trabajo', 404, 'not_found');
  return { id: row.id, status: row.status, error: row.error };
}

const blobStamp = (row: { size: number; mtimeMs: number }) => `${row.size}:${row.mtimeMs}`;

/** An attachment's bytes, asking the worker for them the first time. */
export async function getAttachment(
  viewer: NoteViewer,
  id: string,
): Promise<{ path: string; bytes: Buffer }> {
  const row = await readableFile(viewer, id);
  if (row.kind !== 'attachment') throw notFound();

  const cached = async () => {
    const [blob] = await db.select().from(vaultBlobs).where(eq(vaultBlobs.fileId, id));
    return blob?.stamp === blobStamp(row) ? Buffer.from(blob.dataBase64, 'base64') : null;
  };
  let bytes = await cached();
  if (!bytes) {
    await assertEnabled();
    const jobId = await queue({ op: 'blob', fileId: id, actor: 'AgentDesk' }, 'AgentDesk');
    const deadline = Date.now() + BLOB_WAIT_MS;
    while (!bytes && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      const [job] = await db
        .select({ status: obsidianJobs.status, error: obsidianJobs.error })
        .from(obsidianJobs)
        .where(eq(obsidianJobs.id, jobId));
      if (job?.status === 'failed') throw conflict(job.error ?? 'No se pudo leer el adjunto');
      bytes = await cached();
    }
    if (!bytes) throw new DomainError('El worker no responde', 503);
  }
  return { path: row.path, bytes };
}

// ---------------------------------------------------------------------------
// Proposals
// ---------------------------------------------------------------------------

const PROPOSAL = { proposal: vaultProposals, agentName: agents.name };

function toProposal(
  { proposal, agentName }: { proposal: typeof vaultProposals.$inferSelect; agentName: string },
  current?: string | null,
): VaultProposalDTO {
  return {
    id: proposal.id,
    agentId: proposal.agentId,
    agentName,
    action: proposal.action,
    vault: proposal.vault,
    path: proposal.path,
    fileId: proposal.fileId,
    content: proposal.content,
    reason: proposal.reason,
    status: proposal.status,
    message: proposal.message,
    decidedBy: proposal.decidedBy,
    createdAt: proposal.createdAt.toISOString(),
    ...(current !== undefined ? { current } : {}),
  };
}

export async function createProposal(
  viewer: NoteViewer,
  input: VaultProposalInput,
): Promise<VaultProposalDTO> {
  if (viewer.type !== 'agent') throw forbidden('Las propuestas son de agentes');
  await assertEnabled();

  let target: { vault: VaultId; path: string; fileId: string | null; baseHash: string };
  if (input.action === 'create') {
    requireNotePermission(viewer, 'notes:create');
    // Whether something is already there is not revealed: approving checks it.
    const path = safely(() => checkFilePath(input.path!));
    if (path.startsWith('trash/')) throw invalid('No se crean archivos en la papelera');
    target = { vault: input.vault!, path, fileId: null, baseHash: '' };
  } else {
    const row = await readableFile(viewer, input.fileId!);
    if (row.kind !== 'note' || row.problem) throw invalid('Ese archivo no se puede editar');
    const [share] = await db
      .select({ canWrite: vaultShares.canWrite })
      .from(vaultShares)
      .where(and(eq(vaultShares.fileId, row.id), eq(vaultShares.agentId, viewer.agentId)));
    const allowed = mayWrite({
      own: row.authorAgentId === viewer.agentId,
      visibility: row.visibility,
      shareCanWrite: share?.canWrite === true,
      scopes: viewer.scopes,
    });
    if (!allowed) throw forbidden('No tienes permiso para modificar este archivo');
    if (row.hash !== input.baseHash) {
      throw conflict('El archivo cambió desde que lo leíste: vuelve a leerlo');
    }
    target = { vault: row.vault, path: row.path, fileId: row.id, baseHash: row.hash };
  }

  const pending = await db
    .select()
    .from(vaultProposals)
    .where(and(eq(vaultProposals.agentId, viewer.agentId), eq(vaultProposals.status, 'pending')));
  // The same request twice is one proposal.
  const same = pending.find(
    (row) =>
      row.vault === target.vault &&
      row.path === target.path &&
      row.content === input.content &&
      row.baseHash === target.baseHash,
  );
  if (!same && pending.length >= MAX_PENDING_PER_AGENT) {
    throw conflict('Tienes demasiadas propuestas pendientes');
  }

  const [row] = same
    ? [same]
    : await db
        .insert(vaultProposals)
        .values({
          ...target,
          agentId: viewer.agentId,
          action: input.action,
          content: input.content,
          reason: input.reason ?? null,
        })
        .returning();
  const [agent] = await db.select({ name: agents.name }).from(agents).where(eq(agents.id, viewer.agentId));
  return toProposal({ proposal: row, agentName: agent.name });
}

/** A person sees every proposal; an agent only its own. */
export async function listProposals(viewer: NoteViewer): Promise<VaultProposalDTO[]> {
  const rows = await db
    .select(PROPOSAL)
    .from(vaultProposals)
    .innerJoin(agents, eq(agents.id, vaultProposals.agentId))
    .where(viewer.type === 'agent' ? eq(vaultProposals.agentId, viewer.agentId) : undefined)
    .orderBy(
      sql`case when ${vaultProposals.status} = 'pending' then 0 else 1 end`,
      desc(vaultProposals.createdAt),
    )
    .limit(100);

  if (viewer.type === 'agent') return rows.map((row) => toProposal(row));

  // What would be replaced, so the person can compare.
  const ids = rows
    .filter((row) => row.proposal.status === 'pending' && row.proposal.fileId)
    .map((row) => row.proposal.fileId!);
  const files =
    ids.length > 0
      ? await db
          .select({ id: vaultFiles.id, content: vaultFiles.content })
          .from(vaultFiles)
          .where(inArray(vaultFiles.id, ids))
      : [];
  const current = new Map(files.map((file) => [file.id, file.content]));
  return rows.map((row) => toProposal(row, current.get(row.proposal.fileId ?? '') ?? null));
}

export async function countPendingProposals(): Promise<number> {
  const [row] = await db
    .select({ value: sql<number>`count(*)`.mapWith(Number) })
    .from(vaultProposals)
    .where(eq(vaultProposals.status, 'pending'));
  return row.value;
}

export async function decideProposal(
  viewer: NoteViewer,
  id: string,
  decision: 'approve' | 'reject',
  person: VaultPerson,
): Promise<{ jobId: string | null }> {
  requireHuman(viewer, 'aprobar propuestas');
  if (decision === 'approve') await assertEnabled();

  // Guarded on `pending`: two decisions cannot both win.
  const [row] = await db
    .update(vaultProposals)
    .set({
      status: decision === 'approve' ? 'approved' : 'rejected',
      decidedBy: person.name,
      decidedAt: new Date(),
    })
    .where(and(eq(vaultProposals.id, id), eq(vaultProposals.status, 'pending')))
    .returning();
  if (!row) throw conflict('La propuesta ya está decidida');

  await logActivity({
    actor: { type: 'human', id: person.id, name: person.name },
    action: `vault.proposal.${row.status}`,
    entityType: 'vault_file',
    meta: { title: row.path, vault: row.vault },
  });
  if (decision === 'reject') return { jobId: null };

  const [agent] = await db.select({ name: agents.name }).from(agents).where(eq(agents.id, row.agentId));
  const base = {
    vault: row.vault,
    path: row.path,
    content: row.content,
    actor: `${agent.name} (aprobado por ${person.name})`,
    proposalId: row.id,
  };
  const jobId = await queue(
    row.action === 'create'
      ? { op: 'create', ...base, agentId: row.agentId }
      : { op: 'write', ...base, baseHash: row.baseHash },
    person.name,
  );
  return { jobId };
}
