import 'server-only';

import { and, asc, desc, eq, gte, inArray, isNull, ne, sql, type SQL } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import {
  agents,
  noteCategories,
  noteFavorites,
  noteLinks,
  noteReviews,
  noteTagLinks,
  noteTags,
  noteShares,
  noteVersions,
  notes,
  projects,
  type Note,
} from '@/lib/db/schema';
import {
  afterEdit,
  assertEditable,
  assertRevision,
  STALE_NOTE_MESSAGE,
  transition,
} from '@/lib/notes/lifecycle';
import { DomainError, forbidden, invalid, type ErrorCode } from '@/lib/domain/errors';
import { prefixQuery, snippet } from '@/lib/notes/search';
import type { NoteStatus } from '@/lib/notes/lifecycle';
import {
  findTagId,
  folderSubtree,
  getTemplate,
  listFolders,
  requireCategory,
  requireFolder,
  resolveTagIds,
} from '@/lib/domain/note-organization';
import {
  canWriteNote,
  readableNotes,
  requireHuman,
  requireNotePermission,
  type NoteViewer,
} from '@/lib/domain/note-access';
import { serializeNote } from '@/lib/domain/serialize';
import { markdownFileToNote, noteToMarkdownFile } from '@/lib/notes/frontmatter';
import { joinNoteContent, noteExcerpt } from '@/lib/notes/markdown';
import { uniqueTagNames } from '@/lib/notes/tags';
import { extractWikiLinks, normalizeTitle } from '@/lib/notes/wikilinks';
import { emitEvent } from '@/lib/domain/events';
import type {
  NoteAccessDTO,
  NoteDetailDTO,
  NoteListItemDTO,
  NoteRef,
  NoteTagRef,
  NoteReviewDTO,
  NoteVersionDTO,
} from '@/lib/types';
import {
  NOTE_CONTENT_MAX,
  type NoteAccessInput,
  type NoteAppendInput,
  type NoteCreateInput,
  type NoteImportInput,
  type NoteTransitionInput,
  type NoteUpdateInput,
  type NoteUpsertInput,
} from '@/lib/validation';

/**
 * Who is writing. Humans and agents are both first-class authors, and the
 * denormalised name keeps the note readable after the agent is deleted.
 */
export type NoteAuthor = {
  type: 'human' | 'agent' | 'system';
  id: string | null;
  name: string;
};

const SYSTEM_AUTHOR: NoteAuthor = { type: 'system', id: null, name: 'Sistema' };

/**
 * Thrown when a title is already taken.
 *
 * The title is the identity of a note — it is what `[[wiki links]]` point at —
 * so the database keeps a unique index on it. The domain reports the clash with
 * its own error instead of an HTTP status to stay free of transport concerns;
 * the route turns it into a 409.
 */
export class DuplicateNoteTitleError extends DomainError {
  constructor(readonly title: string) {
    super(`Ya existe una nota titulada «${title}»`, 409, 'title_taken');
    this.name = 'DuplicateNoteTitleError';
  }
}

/** The note disappeared between the lookup and the write. */
export class NoteNotFoundError extends DomainError {
  constructor(readonly titleOrId: string) {
    super(`No existe la nota ${titleOrId}`, 404, 'not_found');
    this.name = 'NoteNotFoundError';
  }
}

/** The body would exceed `NOTE_CONTENT_MAX`, so the append is refused whole. */
export class NoteTooLargeError extends DomainError {
  constructor() {
    super(`La nota superaría el máximo de ${NOTE_CONTENT_MAX} caracteres`, 422, 'too_large');
    this.name = 'NoteTooLargeError';
  }
}

/** Someone else wrote the note while we were writing it; retry the request. */
export class NoteConflictError extends DomainError {
  constructor(
    message = 'La nota está cambiando; vuelve a intentarlo',
    code: ErrorCode = 'revision_conflict',
    details: Record<string, unknown> | null = null,
  ) {
    super(message, 409, code, details);
    this.name = 'NoteConflictError';
  }
}

type TitleEntry = { id: string; title: string };

/** Drizzle wraps the driver's error: the code is on the cause. */
function isUniqueViolation(error: unknown): boolean {
  const failure = error as { code?: string; cause?: { code?: string } } | null;
  return (failure?.code ?? failure?.cause?.code) === '23505';
}

/**
 * Every note title, keyed by its normalised form (case- and accent-insensitive).
 *
 * Resolution is done in memory rather than in SQL because it has to use exactly
 * the same normalisation as the link parser. A mismatch between the two would
 * produce backlinks that silently disappear.
 */
async function titleIndex(viewer?: NoteViewer): Promise<Map<string, TitleEntry>> {
  // Without a viewer the index covers the whole vault: only for keeping titles
  // unique and links resolved, never for building a response.
  const rows = await db
    .select({ id: notes.id, title: notes.title })
    .from(notes)
    .where(viewer ? readableNotes(viewer) : undefined);

  const index = new Map<string, TitleEntry>();
  for (const row of rows) {
    const key = normalizeTitle(row.title);
    if (key.length > 0 && !index.has(key)) index.set(key, row);
  }

  return index;
}

function toRef(row: { id: string; title: string }): NoteRef {
  return { id: row.id, title: row.title };
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export const NOTE_SORTS = ['updated', 'created', 'title'] as const;
export type NoteSort = (typeof NOTE_SORTS)[number];

export type NoteFilters = {
  search?: string;
  projectId?: string;
  authorType?: 'human' | 'agent' | 'system';
  authorId?: string;
  status?: NoteStatus;
  /** Waiting for review: pending or in review. */
  review?: '1';
  folderId?: string;
  category?: string;
  tag?: string;
  /** Agent group of the authoring agent. */
  groupId?: string;
  /** Only the notes this person starred. */
  favoriteOf?: string;
  updatedSince?: Date;
  /** Without it: relevance when searching, otherwise last modified. */
  sort?: NoteSort;
  limit?: number;
  offset?: number;
};

const searchVector = sql`note_search_vector(${notes.title}, ${notes.contentMd})`;

/** Web search syntax over stemmed words, plus word beginnings. */
function searchQuery(text: string): SQL {
  const stemmed = sql`websearch_to_tsquery('pg_catalog.spanish', note_fold(${text}))`;
  const exact = sql`websearch_to_tsquery('pg_catalog.simple', note_fold(${text}))`;
  const prefix = prefixQuery(text);

  return prefix
    ? sql`(${stemmed} || ${exact} || to_tsquery('pg_catalog.simple', ${prefix}))`
    : sql`(${stemmed} || ${exact})`;
}

/** Conditions shared by the page and the count, so they can never disagree. */
async function filterConditions(viewer: NoteViewer, filters: NoteFilters) {
  const folderIds = filters.folderId ? await folderSubtree(filters.folderId) : null;
  // An unknown tag matches nothing, not everything.
  const tagId = filters.tag ? await findTagId(filters.tag) : null;

  return [
    // Before search, count and paging, so hidden notes never show in any of them.
    readableNotes(viewer),
    filters.projectId ? eq(notes.projectId, filters.projectId) : undefined,
    filters.authorType ? eq(notes.authorType, filters.authorType) : undefined,
    filters.authorId ? eq(notes.authorId, filters.authorId) : undefined,
    filters.status ? eq(notes.status, filters.status) : undefined,
    filters.review ? inArray(notes.status, ['pending_review', 'in_review']) : undefined,
    folderIds ? inArray(notes.folderId, folderIds) : undefined,
    filters.category
      ? sql`${notes.categoryId} in (select ${noteCategories.id} from ${noteCategories} where ${noteCategories.slug} = ${filters.category})`
      : undefined,
    filters.tag
      ? tagId
        ? sql`exists (select 1 from ${noteTagLinks} where ${noteTagLinks.noteId} = ${notes.id} and ${noteTagLinks.tagId} = ${tagId})`
        : sql`false`
      : undefined,
    filters.groupId
      ? and(
          eq(notes.authorType, 'agent'),
          sql`${notes.authorId} in (select ${agents.id} from ${agents} where ${agents.groupId} = ${filters.groupId})`,
        )
      : undefined,
    filters.favoriteOf
      ? sql`exists (select 1 from ${noteFavorites} where ${noteFavorites.noteId} = ${notes.id} and ${noteFavorites.userId} = ${filters.favoriteOf})`
      : undefined,
    filters.updatedSince ? gte(notes.updatedAt, filters.updatedSince) : undefined,
    filters.search ? sql`${searchVector} @@ ${searchQuery(filters.search)}` : undefined,
  ].filter((condition) => condition !== undefined);
}

/** Tags of several notes, by name. */
async function tagsOf(ids: string[]): Promise<Map<string, NoteTagRef[]>> {
  const rows = await db
    .select({ noteId: noteTagLinks.noteId, id: noteTags.id, name: noteTags.name })
    .from(noteTagLinks)
    .innerJoin(noteTags, eq(noteTags.id, noteTagLinks.tagId))
    .where(inArray(noteTagLinks.noteId, ids))
    .orderBy(asc(noteTags.name));

  const map = new Map<string, NoteTagRef[]>();
  for (const { noteId, ...tag } of rows) map.set(noteId, [...(map.get(noteId) ?? []), tag]);
  return map;
}

/** How many readable notes are in each state: the review inbox counter. */
export async function countByStatus(viewer: NoteViewer): Promise<Record<string, number>> {
  const rows = await db
    .select({ status: notes.status, value: sql<number>`count(*)`.mapWith(Number) })
    .from(notes)
    .where(readableNotes(viewer))
    .groupBy(notes.status);

  return Object.fromEntries(rows.map((row) => [row.status, row.value]));
}

/** Every readable title, to resolve `[[links]]` whatever the list is filtered by. */
export async function listNoteTitles(viewer: NoteViewer): Promise<NoteRef[]> {
  return db
    .select({ id: notes.id, title: notes.title })
    .from(notes)
    .where(readableNotes(viewer))
    .orderBy(asc(notes.title));
}

export async function listNotes(
  viewer: NoteViewer,
  filters: NoteFilters = {},
): Promise<NoteListItemDTO[]> {
  const conditions = await filterConditions(viewer, filters);
  const limit = filters.limit ?? 500;
  const offset = filters.offset ?? 0;

  const matchingRows = await db
    .select({ note: notes, project: projects, category: noteCategories })
    .from(notes)
    .leftJoin(projects, eq(notes.projectId, projects.id))
    .leftJoin(noteCategories, eq(notes.categoryId, noteCategories.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(
      ...(filters.search && !filters.sort
        ? [desc(sql`ts_rank(${searchVector}, ${searchQuery(filters.search)})`)]
        : []),
      ...(filters.sort === 'title' ? [asc(sql`lower(${notes.title})`)] : []),
      ...(filters.sort === 'created' ? [desc(notes.createdAt)] : []),
      desc(notes.updatedAt),
      asc(notes.id),
    )
    .limit(limit)
    .offset(offset);

  if (matchingRows.length === 0) return [];

  const ids = matchingRows.map((row) => row.note.id);

  const tags = await tagsOf(ids);
  const [outgoing, incoming] = await Promise.all([
    // Each count joins the note on the other end: hidden links are not counted.
    db
      .select({ from: noteLinks.fromNoteId })
      .from(noteLinks)
      .innerJoin(notes, eq(notes.id, noteLinks.toNoteId))
      .where(and(inArray(noteLinks.fromNoteId, ids), readableNotes(viewer))),
    db
      .select({ to: noteLinks.toNoteId })
      .from(noteLinks)
      .innerJoin(notes, eq(notes.id, noteLinks.fromNoteId))
      .where(and(inArray(noteLinks.toNoteId, ids), readableNotes(viewer))),
  ]);

  const outgoingCount = new Map<string, number>();
  for (const row of outgoing) {
    outgoingCount.set(row.from, (outgoingCount.get(row.from) ?? 0) + 1);
  }

  const backlinkCount = new Map<string, number>();
  for (const row of incoming) {
    backlinkCount.set(row.to, (backlinkCount.get(row.to) ?? 0) + 1);
  }

  const items: NoteListItemDTO[] = matchingRows.map(({ note, project, category }) => {
    const base = serializeNote(note);

    return {
      id: note.id,
      status: note.status,
      revision: note.revision,
      version: note.version,
      visibility: note.visibility,
      folderId: note.folderId,
      category: category ? { id: category.id, slug: category.slug, name: category.name } : null,
      tags: (tags.get(note.id) ?? []).map((tag) => tag.name),
      title: note.title,
      excerpt: filters.search
        ? snippet(note.contentMd, filters.search)
        : noteExcerpt(note.contentMd, note.title),
      authorType: note.authorType,
      authorId: note.authorId,
      authorName: note.authorName,
      projectId: note.projectId,
      project: project
        ? {
            id: project.id,
            name: project.name,
            identifier: project.identifier,
            color: project.color,
          }
        : null,
      updatedAt: base.updatedAt,
      createdAt: base.createdAt,
      outgoingCount: outgoingCount.get(note.id) ?? 0,
      backlinkCount: backlinkCount.get(note.id) ?? 0,
    };
  });

  return items;
}

/** Total rows matching the filters, for the paging envelope. */
export async function countNotes(viewer: NoteViewer, filters: NoteFilters = {}): Promise<number> {
  const conditions = await filterConditions(viewer, filters);
  const [row] = await db
    .select({ value: sql<number>`count(*)`.mapWith(Number) })
    .from(notes)
    .where(conditions.length > 0 ? and(...conditions) : undefined);

  return row?.value ?? 0;
}

export type NotePage = {
  notes: NoteListItemDTO[];
  total: number;
  limit: number;
  offset: number;
  /** Offset for the next page, or `null` when this is the last one. */
  nextOffset: number | null;
};

/** One page plus the metadata the API returns, counted with the same filters. */
export async function listNotesPage(
  viewer: NoteViewer,
  filters: NoteFilters = {},
  limit = 100,
  offset = 0,
): Promise<NotePage> {
  const [notes, total] = await Promise.all([
    listNotes(viewer, { ...filters, limit, offset }),
    countNotes(viewer, filters),
  ]);

  return {
    notes,
    total,
    limit,
    offset,
    nextOffset: offset + notes.length < total ? offset + notes.length : null,
  };
}

/** `null` both when the note does not exist and when the viewer may not read it. */
export async function getNote(viewer: NoteViewer, id: string): Promise<NoteDetailDTO | null> {
  return loadDetail(viewer, id, readableNotes(viewer));
}

/**
 * `access` decides whether the note itself is returned; everything linked from
 * it is always filtered by the viewer.
 */
async function loadDetail(
  viewer: NoteViewer,
  id: string,
  access: SQL | undefined,
): Promise<NoteDetailDTO | null> {
  const [row] = await db
    .select({ note: notes, project: projects })
    .from(notes)
    .leftJoin(projects, eq(notes.projectId, projects.id))
    .where(and(eq(notes.id, id), access))
    .limit(1);

  if (!row) return null;

  const index = await titleIndex(viewer);

  // Outgoing links are resolved from the content on every read, so they stay
  // correct even when the target was renamed or deleted in the meantime.
  const outgoing = extractWikiLinks(row.note.contentMd).map((target) => {
    const found = index.get(normalizeTitle(target));
    return { title: target, note: found ? toRef(found) : null };
  });

  const [tags, folders, categories] = await Promise.all([
    tagsOf([id]),
    row.note.folderId ? listFolders() : Promise.resolve([]),
    row.note.categoryId
      ? db.select().from(noteCategories).where(eq(noteCategories.id, row.note.categoryId))
      : Promise.resolve([]),
  ]);
  const folder = folders.find((candidate) => candidate.id === row.note.folderId);
  const category = categories[0];

  const [reviews, backlinkRows, relatedRows] = await Promise.all([
    listReviews(id),
    db
      .select({ id: notes.id, title: notes.title })
      .from(noteLinks)
      .innerJoin(notes, eq(notes.id, noteLinks.fromNoteId))
      .where(and(eq(noteLinks.toNoteId, id), readableNotes(viewer)))
      .orderBy(asc(notes.title)),
    row.note.projectId
      ? db
          .select({ id: notes.id, title: notes.title })
          .from(notes)
          .where(
            and(eq(notes.projectId, row.note.projectId), ne(notes.id, id), readableNotes(viewer)),
          )
          .orderBy(asc(notes.title))
          .limit(20)
      : Promise.resolve([] as NoteRef[]),
  ]);

  return {
    note: serializeNote(row.note),
    folder: folder ? { id: folder.id, path: folder.path } : null,
    category: category ? { id: category.id, slug: category.slug, name: category.name } : null,
    tags: tags.get(id) ?? [],
    reviews,
    project: row.project
      ? {
          id: row.project.id,
          name: row.project.name,
          identifier: row.project.identifier,
          color: row.project.color,
        }
      : null,
    backlinks: backlinkRows.map(toRef),
    outgoing,
    related: relatedRows.map(toRef),
  };
}

/** Resolution of one `[[title]]`, used when a link does not point anywhere yet. */
export async function findNoteByTitle(
  viewer: NoteViewer,
  title: string,
): Promise<NoteRef | null> {
  const index = await titleIndex(viewer);
  const found = index.get(normalizeTitle(title));
  return found ? toRef(found) : null;
}

/** Full detail addressed by title, which is how agents refer to a note. */
export async function getNoteByTitle(
  viewer: NoteViewer,
  title: string,
): Promise<NoteDetailDTO | null> {
  const ref = await findNoteByTitle(viewer, title);
  return ref ? getNote(viewer, ref.id) : null;
}

// ---------------------------------------------------------------------------
// Link maintenance
// ---------------------------------------------------------------------------

/** Recomputes the `note_links` rows that start at one note. */
export async function rebuildLinks(noteId: string): Promise<void> {
  const [row] = await db
    .select({ contentMd: notes.contentMd })
    .from(notes)
    .where(eq(notes.id, noteId))
    .limit(1);

  if (!row) return;

  const index = await titleIndex();
  const targets = new Set<string>();

  for (const target of extractWikiLinks(row.contentMd)) {
    const found = index.get(normalizeTitle(target));
    // A note linking to itself is shown as an unrelated link, not a backlink.
    if (found && found.id !== noteId) targets.add(found.id);
  }

  await db.transaction(async (tx) => {
    await tx.delete(noteLinks).where(eq(noteLinks.fromNoteId, noteId));

    if (targets.size > 0) {
      await tx
        .insert(noteLinks)
        .values([...targets].map((toNoteId) => ({ fromNoteId: noteId, toNoteId })))
        .onConflictDoNothing();
    }
  });
}

/**
 * Recomputes every link in the vault.
 *
 * Needed after a rename: a note that used to point at the old title must now
 * point at the new one, and any note that already used the new title starts
 * pointing somewhere else.
 */
export async function rebuildAllLinks(): Promise<number> {
  const rows = await db
    .select({ id: notes.id, title: notes.title, contentMd: notes.contentMd })
    .from(notes);

  const index = new Map<string, string>();
  for (const row of rows) {
    const key = normalizeTitle(row.title);
    if (key.length > 0) index.set(key, row.id);
  }

  const pairs: { fromNoteId: string; toNoteId: string }[] = [];

  for (const row of rows) {
    const resolved = new Set<string>();

    for (const target of extractWikiLinks(row.contentMd)) {
      const toNoteId = index.get(normalizeTitle(target));
      if (toNoteId && toNoteId !== row.id) resolved.add(toNoteId);
    }

    for (const toNoteId of resolved) pairs.push({ fromNoteId: row.id, toNoteId });
  }

  await db.transaction(async (tx) => {
    await tx.delete(noteLinks);
    if (pairs.length > 0) {
      await tx.insert(noteLinks).values(pairs).onConflictDoNothing();
    }
  });

  return pairs.length;
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

// Every write goes through `saveNote` or a compare-and-swap on `revision`, so
// nobody overwrites what they have not read.

function actorKind(viewer: NoteViewer) {
  return viewer.type === 'human' ? 'human' : 'agent';
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function versionRow(tx: Tx, note: Note, author: NoteAuthor, reason: string) {
  const [category] = note.categoryId
    ? await tx
        .select({ name: noteCategories.name })
        .from(noteCategories)
        .where(eq(noteCategories.id, note.categoryId))
    : [];

  return {
    noteId: note.id,
    version: note.version,
    title: note.title,
    contentMd: note.contentMd,
    authorType: author.type,
    authorId: author.id,
    authorName: author.name,
    originAuthor: note.originAuthor,
    reason,
    category: category?.name ?? null,
  };
}

async function setTags(tx: Tx, noteId: string, tagIds: string[]) {
  await tx.delete(noteTagLinks).where(eq(noteTagLinks.noteId, noteId));
  if (tagIds.length > 0) {
    await tx.insert(noteTagLinks).values(tagIds.map((tagId) => ({ noteId, tagId })));
  }
}

/** The columns behind the metadata of a write. Refuses what does not exist. */
async function metadataColumns(input: {
  folderId?: string | null;
  category?: string | null;
  suggestedTags?: string[];
}) {
  if (input.folderId) await requireFolder(input.folderId);
  // `undefined` leaves the category alone, `null` removes it.
  const categoryId = input.category
    ? (await requireCategory(input.category)).id
    : input.category === null
      ? null
      : undefined;

  return {
    folderId: input.folderId,
    categoryId,
    suggestedTags: input.suggestedTags && uniqueTagNames(input.suggestedTags),
  };
}

/** The note as the viewer may see it, or `null`. */
async function readableRow(viewer: NoteViewer, id: string): Promise<Note | null> {
  const [row] = await db
    .select()
    .from(notes)
    .where(and(eq(notes.id, id), readableNotes(viewer)))
    .limit(1);
  return row ?? null;
}

async function assertWritable(viewer: NoteViewer, id: string): Promise<void> {
  if (!(await canWriteNote(viewer, id))) throw forbidden('No tienes permiso para modificar esta nota');
}

type NoteChanges = {
  title?: string;
  contentMd?: string;
  projectId?: string | null;
  taskId?: string | null;
  folderId?: string | null;
  categoryId?: string | null;
  suggestedTags?: string[];
};

/**
 * Applies an edit on top of the revision in `current`, recording a version and
 * dropping the approval when the content changed. Fails if anyone wrote first.
 */
async function saveNote(
  current: Note,
  changes: NoteChanges,
  author: NoteAuthor,
  reason: string,
  {
    executor = db,
    originAuthor,
    tags,
  }: {
    executor?: Pick<typeof db, 'transaction'>;
    // Declared origin of this change. It names who asked; it grants nothing.
    originAuthor?: string | null;
    // Tag names to leave on the note.
    tags?: string[];
  } = {},
): Promise<void> {
  const { changed, ...next } = afterEdit(current, changes);
  const patch = Object.fromEntries(
    Object.entries(changes).filter(
      ([key, value]) =>
        value !== undefined &&
        JSON.stringify(value) !== JSON.stringify(current[key as keyof NoteChanges]),
    ),
  );
  if (Object.keys(patch).length === 0 && !tags) return;

  await executor.transaction(async (tx) => {
    const [row] = await tx
      .update(notes)
      .set({ ...patch, ...next, revision: current.revision + 1, updatedAt: new Date() })
      .where(and(eq(notes.id, current.id), eq(notes.revision, current.revision)))
      .returning();
    if (!row) throw new NoteConflictError(STALE_NOTE_MESSAGE);
    if (tags) await setTags(tx, current.id, await resolveTagIds(tags, tx));
    if (!changed) return;

    const version = await versionRow(tx, row, author, reason);
    await tx
      .insert(noteVersions)
      .values({ ...version, originAuthor: originAuthor ?? version.originAuthor });
    await tx
      .update(noteReviews)
      .set({ invalidatedAt: new Date() })
      .where(
        and(
          eq(noteReviews.noteId, current.id),
          eq(noteReviews.kind, 'approval'),
          isNull(noteReviews.invalidatedAt),
        ),
      );
  });
}

/** A new note and its first version, or nothing. */
async function insertNote(
  values: typeof notes.$inferInsert,
  author: NoteAuthor,
  reason: string,
  tags: string[] = [],
): Promise<Note> {
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx.insert(notes).values(values).returning();
      if (tags.length > 0) await setTags(tx, row.id, await resolveTagIds(tags, tx));
      await tx.insert(noteVersions).values(await versionRow(tx, row, author, reason));
      return row;
    });
  } catch (error) {
    // The title pre-checks can lose a race; the index is the real guarantee.
    if (isUniqueViolation(error)) throw new DuplicateNoteTitleError(values.title);
    throw error;
  }
}

export async function createNote(
  viewer: NoteViewer,
  input: NoteCreateInput,
  author: NoteAuthor = SYSTEM_AUTHOR,
): Promise<NoteDetailDTO> {
  requireNotePermission(viewer, 'notes:create');
  if (input.tags) requireHuman(viewer, 'asignar etiquetas: propónlas en suggestedTags');

  const template = input.template ? await getTemplate(input.template) : null;
  if (input.template && !template) throw invalid('La plantilla no existe');
  const metadata = await metadataColumns(input);
  const contentMd =
    input.contentMd ||
    (template?.contentMd ?? '')
      .replaceAll('{{titulo}}', input.title)
      .replaceAll('{{fecha}}', new Date().toISOString().slice(0, 10));

  const index = await titleIndex();
  if (index.has(normalizeTitle(input.title))) throw new DuplicateNoteTitleError(input.title);

  const { id } = await insertNote(
    {
      title: input.title,
      contentMd,
      folderId: metadata.folderId ?? null,
      categoryId:
        input.category === undefined ? (template?.categoryId ?? null) : (metadata.categoryId ?? null),
      suggestedTags: metadata.suggestedTags ?? [],
      projectId: input.projectId ?? null,
      taskId: input.taskId ?? null,
      source: 'app',
      authorType: author.type,
      authorId: author.id,
      authorName: author.name,
      originAuthor: input.originAuthor ?? null,
    },
    author,
    input.reason || 'Creación',
    input.tags,
  );

  // Every link in the vault is recomputed, not just the new note's: a title
  // that did not exist until now may well be what some other note was already
  // pointing at with a dangling `[[link]]`.
  await rebuildAllLinks();

  emitEvent('note.changed', { id, action: 'created', title: input.title });
  // The creator gets its own note back even without a read permission.
  return (await loadDetail(viewer, id, undefined))!;
}

export async function updateNote(
  viewer: NoteViewer,
  id: string,
  input: NoteUpdateInput,
  author: NoteAuthor,
): Promise<NoteDetailDTO | null> {
  const current = await readableRow(viewer, id);
  if (!current) return null;
  await assertWritable(viewer, id);
  assertRevision(current.revision, input.expectedRevision);
  assertEditable(actorKind(viewer), current.status);
  if (input.tags) requireHuman(viewer, 'asignar etiquetas: propónlas en suggestedTags');
  const metadata = await metadataColumns(input);

  const renamed = input.title !== undefined && input.title !== current.title;
  if (renamed) {
    const clash = (await titleIndex()).get(normalizeTitle(input.title!));
    if (clash && clash.id !== id) throw new DuplicateNoteTitleError(input.title!);
  }

  try {
    await saveNote(
      current,
      {
        title: input.title,
        contentMd: input.contentMd,
        projectId: input.projectId,
        taskId: input.taskId,
        ...metadata,
      },
      author,
      input.reason || (renamed ? 'Renombrado' : 'Edición'),
      { originAuthor: input.originAuthor, tags: input.tags },
    );
  } catch (error) {
    if (isUniqueViolation(error)) throw new DuplicateNoteTitleError(input.title ?? current.title);
    throw error;
  }

  if (renamed) {
    await rebuildAllLinks();
  } else if (input.contentMd !== undefined) {
    await rebuildLinks(id);
  }

  // The body is not in the payload: a note can be 200 KB, and a receiver that
  // wants it can ask for it — the title is what identifies a note in the vault.
  emitEvent('note.changed', {
    id,
    action: renamed ? 'renamed' : 'updated',
    title: input.title ?? current.title,
  });
  return getNote(viewer, id);
}

/**
 * Appends markdown to the note with that title, creating it when missing.
 *
 * Atomic: the row is locked while permissions, state and revision are checked
 * and the text is written, so concurrent appends queue up and all land.
 */
export async function appendToNote(
  viewer: NoteViewer,
  input: NoteAppendInput,
  author: NoteAuthor = SYSTEM_AUTHOR,
): Promise<{ detail: NoteDetailDTO; created: boolean }> {
  const existing = await findNoteByTitle(viewer, input.title);

  if (!existing) {
    if (!input.createIfMissing) throw new NoteNotFoundError(input.title);

    try {
      return { detail: await createNote(viewer, input, author), created: true };
    } catch (error) {
      // Another request created the same title in the meantime: append to it.
      if (!(error instanceof DuplicateNoteTitleError)) throw error;
      if (!(await findNoteByTitle(viewer, input.title))) throw error;
    }
  }

  const target = existing ?? (await findNoteByTitle(viewer, input.title));
  if (!target) throw new NoteConflictError();
  const metadata = await metadataColumns(input);

  await db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(notes)
      .where(and(eq(notes.id, target.id), readableNotes(viewer)))
      .for('update');

    if (!current) throw new NoteNotFoundError(input.title);
    if (!(await canWriteNote(viewer, target.id, tx))) {
      throw forbidden('No tienes permiso para modificar esta nota');
    }
    if (input.expectedRevision !== undefined) {
      assertRevision(current.revision, input.expectedRevision);
    }
    assertEditable(actorKind(viewer), current.status);

    const next = joinNoteContent(current.contentMd, input.contentMd, input.separator ?? '\n\n');
    if (next.length > NOTE_CONTENT_MAX) throw new NoteTooLargeError();

    await saveNote(
      current,
      { contentMd: next, ...metadata },
      author,
      input.reason || 'Contenido añadido',
      { executor: tx, originAuthor: input.originAuthor },
    );
  });

  await rebuildLinks(target.id);
  emitEvent('note.changed', { id: target.id, action: 'appended', title: input.title });
  return { detail: (await getNote(viewer, target.id))!, created: false };
}

/**
 * Creates or replaces a note addressed by title.
 *
 * Replacement goes through `updateNote`, so it needs the revision the caller
 * read and keeps the note's id.
 */
export async function upsertNoteByTitle(
  viewer: NoteViewer,
  input: NoteUpsertInput,
  author: NoteAuthor = SYSTEM_AUTHOR,
): Promise<{ detail: NoteDetailDTO; created: boolean }> {
  const target = await findNoteByTitle(viewer, input.title);

  if (!target) {
    if (!input.createIfMissing) throw new NoteNotFoundError(input.title);
    // A creation race ends in "title taken": the winner's body is not replaced.
    return { detail: await createNote(viewer, input, author), created: true };
  }

  if (input.expectedRevision === undefined) {
    const current = await readableRow(viewer, target.id);
    throw new NoteConflictError(
      'Para reemplazar una nota existente indica expectedRevision',
      'revision_required',
      { noteId: target.id, currentRevision: current?.revision },
    );
  }

  const detail = await updateNote(
    viewer,
    target.id,
    {
      expectedRevision: input.expectedRevision,
      reason: input.reason || 'Reemplazo',
      originAuthor: input.originAuthor,
      contentMd: input.contentMd,
      projectId: input.projectId,
      taskId: input.taskId,
      folderId: input.folderId,
      category: input.category,
      suggestedTags: input.suggestedTags,
    },
    author,
  );

  if (!detail) throw new NoteNotFoundError(input.title);
  return { detail, created: false };
}

export async function deleteNote(
  viewer: NoteViewer,
  id: string,
  expectedRevision: number,
): Promise<boolean> {
  requireHuman(viewer, 'eliminar notas');
  const [row] = await db
    .delete(notes)
    .where(and(eq(notes.id, id), eq(notes.revision, expectedRevision)))
    .returning({ id: notes.id, title: notes.title });

  if (!row) {
    if (await readableRow(viewer, id)) throw new NoteConflictError(STALE_NOTE_MESSAGE);
    return false;
  }

  emitEvent('note.changed', { id, action: 'deleted', title: row.title });
  return true;
}

// ---------------------------------------------------------------------------
// Outside changes (Obsidian)
// ---------------------------------------------------------------------------

export const OBSIDIAN_AUTHOR: NoteAuthor = { type: 'system', id: null, name: 'Obsidian' };

/**
 * Text written outside AgentDesk, as a new version waiting for review. Never
 * approved on arrival, whatever the note was.
 */
export async function importExternalVersion(
  id: string,
  expectedRevision: number,
  contentMd: string,
): Promise<Note> {
  if (contentMd.length > NOTE_CONTENT_MAX) throw new NoteTooLargeError();

  const row = await db.transaction(async (tx) => {
    const [current] = await tx.select().from(notes).where(eq(notes.id, id)).for('update');
    if (!current) throw new NoteNotFoundError(id);
    assertRevision(current.revision, expectedRevision);

    const [next] = await tx
      .update(notes)
      .set({
        contentMd,
        version: current.version + 1,
        revision: current.revision + 1,
        approvedVersion: null,
        status: 'pending_review',
        updatedAt: new Date(),
      })
      .where(eq(notes.id, id))
      .returning();

    await tx.insert(noteVersions).values(await versionRow(tx, next, OBSIDIAN_AUTHOR, 'Cambio en Obsidian'));
    await tx
      .update(noteReviews)
      .set({ invalidatedAt: new Date() })
      .where(
        and(
          eq(noteReviews.noteId, id),
          eq(noteReviews.kind, 'approval'),
          isNull(noteReviews.invalidatedAt),
        ),
      );
    return next;
  });

  await rebuildLinks(id);
  emitEvent('note.changed', { id, action: 'updated', title: row.title });
  return row;
}

/** A note from a vault file, pending review. Repeating it changes nothing. */
export async function createExternalNote(
  id: string,
  title: string,
  contentMd: string,
): Promise<Note> {
  const [existing] = await db.select().from(notes).where(eq(notes.id, id)).limit(1);
  if (existing) return existing;
  if (contentMd.length > NOTE_CONTENT_MAX) throw new NoteTooLargeError();
  if ((await titleIndex()).has(normalizeTitle(title))) throw new DuplicateNoteTitleError(title);

  const row = await insertNote(
    {
      id,
      title,
      contentMd,
      source: 'obsidian',
      status: 'pending_review',
      authorType: 'system',
      authorId: null,
      authorName: OBSIDIAN_AUTHOR.name,
    },
    OBSIDIAN_AUTHOR,
    'Importada de Obsidian',
  );
  await rebuildAllLinks();
  emitEvent('note.changed', { id, action: 'created', title });
  return row;
}

// ---------------------------------------------------------------------------
// Review and history
// ---------------------------------------------------------------------------

export type Reviewer = { id: string; name: string };

async function listReviews(noteId: string): Promise<NoteReviewDTO[]> {
  const rows = await db
    .select()
    .from(noteReviews)
    .where(eq(noteReviews.noteId, noteId))
    .orderBy(asc(noteReviews.createdAt));

  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    version: row.version,
    body: row.body,
    userName: row.userName,
    invalidatedAt: row.invalidatedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }));
}

/**
 * Moves a note through its lifecycle. Agents may only submit, with
 * `notes:submit` on a note they can write; `reviewer` is the person deciding.
 */
export async function transitionNote(
  viewer: NoteViewer,
  id: string,
  input: NoteTransitionInput,
  reviewer: Reviewer | null = null,
): Promise<NoteDetailDTO | null> {
  const current = await readableRow(viewer, id);
  if (!current) return null;

  if (viewer.type === 'agent') {
    requireNotePermission(viewer, 'notes:submit');
    await assertWritable(viewer, id);
  }

  assertRevision(current.revision, input.expectedRevision);
  const next = transition(actorKind(viewer), input.action, current);

  const comment = input.comment?.trim() ?? '';
  if (input.action === 'request_changes' && !comment) {
    throw invalid('Explica qué cambios pides');
  }

  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(notes)
      .set({ ...next, revision: current.revision + 1, updatedAt: new Date() })
      .where(and(eq(notes.id, id), eq(notes.revision, current.revision)))
      .returning({ id: notes.id });
    if (!row) throw new NoteConflictError(STALE_NOTE_MESSAGE);

    if (next.approvedVersion === null) {
      await tx
        .update(noteReviews)
        .set({ invalidatedAt: new Date() })
        .where(
          and(
            eq(noteReviews.noteId, id),
            eq(noteReviews.kind, 'approval'),
            isNull(noteReviews.invalidatedAt),
          ),
        );
    }

    if (!reviewer) return;
    const kind =
      input.action === 'approve' ? 'approval' : input.action === 'request_changes' ? 'changes_requested' : 'comment';
    if (kind === 'comment' && !comment) return;

    await tx.insert(noteReviews).values({
      noteId: id,
      kind,
      version: current.version,
      body: comment,
      userId: reviewer.id,
      userName: reviewer.name,
    });
  });

  emitEvent('note.changed', { id, action: next.status, title: current.title });
  return getNote(viewer, id);
}

/** A person's note to the agent. It adds and changes nothing else. */
export async function addReviewComment(
  viewer: NoteViewer,
  id: string,
  body: string,
  reviewer: Reviewer,
): Promise<NoteDetailDTO | null> {
  requireHuman(viewer, 'añadir comentarios de revisión');
  const current = await readableRow(viewer, id);
  if (!current) return null;

  await db.insert(noteReviews).values({
    noteId: id,
    kind: 'comment',
    version: current.version,
    body,
    userId: reviewer.id,
    userName: reviewer.name,
  });

  emitEvent('note.changed', { id, action: 'commented', title: current.title });
  return getNote(viewer, id);
}

/** Newest first. Needs `notes:history` and the note to be readable now. */
export async function listNoteVersions(
  viewer: NoteViewer,
  id: string,
  page: { limit?: number; offset?: number; version?: number } = {},
): Promise<NoteVersionDTO[] | null> {
  requireNotePermission(viewer, 'notes:history');
  if (!(await readableRow(viewer, id))) return null;

  const rows = await db
    .select()
    .from(noteVersions)
    .where(
      and(
        eq(noteVersions.noteId, id),
        page.version ? eq(noteVersions.version, page.version) : undefined,
      ),
    )
    .orderBy(desc(noteVersions.version))
    .limit(page.limit ?? 10_000)
    .offset(page.offset ?? 0);

  return rows.map(({ id: _id, noteId: _noteId, createdAt, ...version }) => ({
    ...version,
    createdAt: createdAt.toISOString(),
  }));
}

/**
 * History for agents: one page of versions without bodies, or a single
 * version with its body.
 */
export async function getNoteHistory(
  viewer: NoteViewer,
  id: string,
  query: { limit: number; offset: number; version?: number },
) {
  if (query.version !== undefined) {
    const versions = await listNoteVersions(viewer, id, { version: query.version });
    return versions ? { versions } : null;
  }

  const versions = await listNoteVersions(viewer, id, query);
  if (!versions) return null;

  const [row] = await db
    .select({ total: sql<number>`count(*)`.mapWith(Number) })
    .from(noteVersions)
    .where(eq(noteVersions.noteId, id));
  const total = row?.total ?? 0;
  const end = query.offset + versions.length;

  return {
    versions: versions.map(({ contentMd, ...version }) => ({
      ...version,
      chars: contentMd.length,
    })),
    total,
    nextOffset: end < total ? end : null,
  };
}

/** Where the note stands and what the reviewer said, newest first. */
export async function getNoteFeedback(
  viewer: NoteViewer,
  id: string,
  page: { limit: number; offset: number },
) {
  const current = await readableRow(viewer, id);
  if (!current) return null;

  const reviews = (await listReviews(id)).reverse();
  const end = page.offset + page.limit;

  return {
    noteId: id,
    status: current.status,
    revision: current.revision,
    version: current.version,
    approvedVersion: current.approvedVersion,
    comments: reviews.slice(page.offset, end).map((review) => ({
      kind: review.kind,
      version: review.version,
      body: review.body,
      by: review.userName,
      at: review.createdAt,
      ...(review.invalidatedAt ? { invalidated: true } : {}),
    })),
    total: reviews.length,
    nextOffset: end < reviews.length ? end : null,
  };
}

// ---------------------------------------------------------------------------
// Import / export
// ---------------------------------------------------------------------------

export type ImportSummary = {
  created: number;
  updated: number;
  /** Files ignored because the title was already taken and `overwrite` was off. */
  skipped: number;
  titles: string[];
};

/**
 * Imports a vault.
 *
 * Titles are the identity, so a file whose title already exists is skipped
 * unless the caller asked to overwrite. Nothing is ever deleted: importing a
 * folder can only add.
 */
export async function importNotes(
  viewer: NoteViewer,
  input: NoteImportInput,
  author: NoteAuthor = SYSTEM_AUTHOR,
): Promise<ImportSummary> {
  requireHuman(viewer, 'importar notas');
  const index = await titleIndex();
  const summary: ImportSummary = { created: 0, updated: 0, skipped: 0, titles: [] };

  for (const file of input.files) {
    const parsed = markdownFileToNote(file.name, file.content);
    const key = normalizeTitle(parsed.title);

    if (key.length === 0) {
      summary.skipped += 1;
      continue;
    }

    const existing = index.get(key);

    if (existing) {
      if (!input.overwrite) {
        summary.skipped += 1;
        continue;
      }

      const [current] = await db.select().from(notes).where(eq(notes.id, existing.id)).limit(1);
      // Archived and discarded notes are restored by hand before being touched.
      if (!current || current.status === 'archived' || current.status === 'discarded') {
        summary.skipped += 1;
        continue;
      }

      try {
        await saveNote(current, { contentMd: parsed.contentMd }, author, 'Importación');
      } catch (error) {
        if (!(error instanceof NoteConflictError)) throw error;
        summary.skipped += 1;
        continue;
      }

      summary.updated += 1;
      summary.titles.push(parsed.title);
      continue;
    }

    try {
      const row = await insertNote(
        {
          title: parsed.title,
          contentMd: parsed.contentMd,
          source: 'obsidian',
          authorType: author.type,
          authorId: author.id,
          authorName: author.name,
        },
        author,
        'Importación',
      );

      index.set(key, { id: row.id, title: row.title });
      summary.created += 1;
      summary.titles.push(parsed.title);
    } catch (error) {
      if (error instanceof DuplicateNoteTitleError) {
        summary.skipped += 1;
        continue;
      }
      throw error;
    }
  }

  await rebuildAllLinks();

  return summary;
}

export type ExportedNote = { fileName: string; contents: string };

/** Every note as a standalone Markdown file, ready to drop into a vault. */
export async function exportNotes(viewer: NoteViewer): Promise<ExportedNote[]> {
  requireHuman(viewer, 'exportar notas');
  const rows = await db.select().from(notes).orderBy(asc(notes.title));
  const used = new Set<string>();
  const files: ExportedNote[] = [];

  for (const note of rows) {
    const base = serializeNote(note);
    const file = noteToMarkdownFile({
      title: note.title,
      contentMd: note.contentMd,
      createdAt: base.createdAt.slice(0, 10),
      updatedAt: base.updatedAt.slice(0, 10),
    });

    // Sanitising can make two different titles collide ("a/b" and "a:b");
    // a ZIP with repeated names would silently lose one of them.
    let fileName = file.fileName;
    let suffix = 2;
    while (used.has(fileName.toLowerCase())) {
      fileName = file.fileName.replace(/\.md$/, ` (${suffix}).md`);
      suffix += 1;
    }

    used.add(fileName.toLowerCase());
    files.push({ fileName, contents: file.contents });
  }

  return files;
}

// ---------------------------------------------------------------------------
// Visibility and ACL: a person's decision
// ---------------------------------------------------------------------------

export async function getNoteAccess(viewer: NoteViewer, id: string): Promise<NoteAccessDTO | null> {
  requireHuman(viewer, 'gestionar permisos de notas');

  const [note] = await db
    .select({ visibility: notes.visibility, revision: notes.revision })
    .from(notes)
    .where(eq(notes.id, id))
    .limit(1);
  if (!note) return null;

  const shares = await db
    .select({ agentId: noteShares.agentId, canWrite: noteShares.canWrite })
    .from(noteShares)
    .where(eq(noteShares.noteId, id));

  return { revision: note.revision, visibility: note.visibility, shares };
}

/** Replaces both at once. The body and `updatedAt` are left alone. */
export async function setNoteAccess(
  viewer: NoteViewer,
  id: string,
  input: NoteAccessInput,
): Promise<NoteAccessDTO | null> {
  requireHuman(viewer, 'cambiar la visibilidad de una nota');

  if (input.shares.length > 0) {
    const found = await db
      .select({ id: agents.id })
      .from(agents)
      .where(inArray(agents.id, input.shares.map((share) => share.agentId)));
    if (found.length !== input.shares.length) throw invalid('Alguno de los agentes no existe');
  }

  const updated = await db.transaction(async (tx) => {
    const [note] = await tx
      .update(notes)
      .set({ visibility: input.visibility, revision: input.expectedRevision + 1 })
      .where(and(eq(notes.id, id), eq(notes.revision, input.expectedRevision)))
      .returning({ title: notes.title });
    if (!note) return null;

    await tx.delete(noteShares).where(eq(noteShares.noteId, id));
    if (input.shares.length > 0) {
      await tx.insert(noteShares).values(input.shares.map((share) => ({ noteId: id, ...share })));
    }
    return note;
  });
  if (!updated) {
    if (await readableRow(viewer, id)) throw new NoteConflictError(STALE_NOTE_MESSAGE);
    return null;
  }

  emitEvent('note.changed', { id, action: 'access', title: updated.title });
  return getNoteAccess(viewer, id);
}
