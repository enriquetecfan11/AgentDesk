import 'server-only';

import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import {
  noteCategories,
  noteFolders,
  notes,
  noteTagAliases,
  noteTagLinks,
  noteTags,
  noteTemplates,
} from '@/lib/db/schema';
import { conflict, DomainError, forbidden, invalid } from '@/lib/domain/errors';
import { readableNotes, requireHuman, type NoteViewer } from '@/lib/domain/note-access';
import { slugifyTag, uniqueTagNames } from '@/lib/notes/tags';
import type {
  NoteCategoryDTO,
  NoteFolderDTO,
  NoteOrganizationDTO,
  NoteTagDTO,
  NoteTemplateDTO,
} from '@/lib/types';

/**
 * Folders, categories, tags and templates.
 *
 * Every mutation asks for a person. Agents read them to choose from; the only
 * thing that can leak a restricted note is a tag name, so their tag list is
 * filtered by what they may read.
 */

export const MAX_FOLDER_DEPTH = 5;

type Executor = Pick<typeof db, 'select' | 'insert'>;

const manage = 'administrar la organización de las notas';
const missing = () => new DomainError('No existe', 404, 'not_found');

/** Turns a unique-index violation into a readable conflict. */
async function unique<T>(message: string, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    const code =
      (error as { code?: string }).code ?? (error as { cause?: { code?: string } }).cause?.code;
    if (code === '23505') throw conflict(message);
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function listFolders(): Promise<NoteFolderDTO[]> {
  const rows = await db.select().from(noteFolders).orderBy(asc(noteFolders.name));
  const out: NoteFolderDTO[] = [];

  const walk = (parentId: string | null, prefix: string, depth: number) => {
    for (const row of rows.filter((candidate) => candidate.parentId === parentId)) {
      const path = prefix ? `${prefix} / ${row.name}` : row.name;
      out.push({ id: row.id, name: row.name, parentId, path, depth });
      walk(row.id, path, depth + 1);
    }
  };
  walk(null, '', 0);

  return out;
}

/** The folder and everything under it. */
export async function folderSubtree(id: string): Promise<string[]> {
  const folders = await listFolders();
  const ids = new Set([id]);
  // Parents come before their children, so one pass is enough.
  for (const folder of folders) {
    if (folder.parentId && ids.has(folder.parentId)) ids.add(folder.id);
  }
  return [...ids];
}

export async function listCategories(): Promise<NoteCategoryDTO[]> {
  return db
    .select({ id: noteCategories.id, slug: noteCategories.slug, name: noteCategories.name })
    .from(noteCategories)
    .orderBy(asc(noteCategories.sortOrder), asc(noteCategories.name));
}

export async function listTemplates(): Promise<NoteTemplateDTO[]> {
  return db
    .select({
      id: noteTemplates.id,
      name: noteTemplates.name,
      categoryId: noteTemplates.categoryId,
    })
    .from(noteTemplates)
    .orderBy(asc(noteTemplates.name));
}

/** By id or, ignoring case, by name. */
export async function getTemplate(idOrName: string) {
  const isId = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(idOrName);
  const [row] = await db
    .select()
    .from(noteTemplates)
    .where(
      isId
        ? eq(noteTemplates.id, idOrName)
        : sql`lower(${noteTemplates.name}) = lower(${idOrName})`,
    )
    .limit(1);
  if (!row) return null;

  const { id, name, categoryId, contentMd } = row;
  return { id, name, categoryId, contentMd };
}

export async function listTags(viewer: NoteViewer): Promise<NoteTagDTO[]> {
  const [tags, aliases] = await Promise.all([
    db.select().from(noteTags).orderBy(asc(noteTags.name)),
    db.select().from(noteTagAliases).orderBy(asc(noteTagAliases.name)),
  ]);

  let visible = tags;
  if (viewer.type === 'agent') {
    const [linked, readable] = await Promise.all([
      db.selectDistinct({ tagId: noteTagLinks.tagId }).from(noteTagLinks),
      db
        .selectDistinct({ tagId: noteTagLinks.tagId })
        .from(noteTagLinks)
        .innerJoin(notes, eq(notes.id, noteTagLinks.noteId))
        .where(readableNotes(viewer)),
    ]);
    const used = new Set(linked.map((row) => row.tagId));
    const seen = new Set(readable.map((row) => row.tagId));
    // Unused tags say nothing about any note; used ones only if one is readable.
    visible = tags.filter((tag) => !used.has(tag.id) || seen.has(tag.id));
  }

  return visible.map((tag) => ({
    id: tag.id,
    name: tag.name,
    aliases: aliases.filter((alias) => alias.tagId === tag.id).map((alias) => alias.name),
  }));
}

export async function listOrganization(viewer: NoteViewer): Promise<NoteOrganizationDTO> {
  if (viewer.type === 'agent' && !viewer.scopes.some((scope) => scope.startsWith('notes:'))) {
    throw forbidden('El token no tiene permisos de notas', 'missing_scope');
  }

  const [folders, categories, tags, templates] = await Promise.all([
    listFolders(),
    listCategories(),
    listTags(viewer),
    listTemplates(),
  ]);
  return { folders, categories, tags, templates };
}

// ---------------------------------------------------------------------------
// Resolution, for note writes and filters
// ---------------------------------------------------------------------------

export async function requireFolder(id: string): Promise<void> {
  const [row] = await db
    .select({ id: noteFolders.id })
    .from(noteFolders)
    .where(eq(noteFolders.id, id))
    .limit(1);
  if (!row) throw invalid('La carpeta no existe');
}

export async function requireCategory(slug: string): Promise<NoteCategoryDTO> {
  const categories = await listCategories();
  const found = categories.find((category) => category.slug === slugifyTag(slug));
  if (!found) {
    throw new DomainError('La categoría no existe', 422, 'invalid', {
      categories: categories.map((category) => category.slug),
    });
  }
  return found;
}

/** The tag a name or alias points at, or `null`. */
export async function findTagId(name: string, executor: Executor = db): Promise<string | null> {
  const slug = slugifyTag(name);
  const [alias] = await executor
    .select({ tagId: noteTagAliases.tagId })
    .from(noteTagAliases)
    .where(eq(noteTagAliases.slug, slug))
    .limit(1);
  if (alias) return alias.tagId;

  const [tag] = await executor
    .select({ id: noteTags.id })
    .from(noteTags)
    .where(eq(noteTags.slug, slug))
    .limit(1);
  return tag?.id ?? null;
}

/** Ids for a list of names, creating the tags that do not exist yet. */
export async function resolveTagIds(names: string[], executor: Executor = db): Promise<string[]> {
  const ids = new Set<string>();
  for (const name of uniqueTagNames(names)) {
    let id = await findTagId(name, executor);
    if (!id) {
      await executor
        .insert(noteTags)
        .values({ name, slug: slugifyTag(name) })
        .onConflictDoNothing();
      id = await findTagId(name, executor);
    }
    if (id) ids.add(id);
  }
  return [...ids];
}

// ---------------------------------------------------------------------------
// Administration (a person only)
// ---------------------------------------------------------------------------

async function checkParent(id: string | null, parentId: string | null) {
  if (!parentId) return;
  const folders = await listFolders();
  const parent = folders.find((folder) => folder.id === parentId);
  if (!parent) throw invalid('La carpeta superior no existe');

  const subtree = id ? await folderSubtree(id) : [];
  if (subtree.includes(parentId)) throw invalid('Una carpeta no puede ir dentro de sí misma');

  const own = folders.find((folder) => folder.id === id);
  const height = own
    ? Math.max(...folders.filter((f) => subtree.includes(f.id)).map((f) => f.depth - own.depth))
    : 0;
  if (parent.depth + 1 + height >= MAX_FOLDER_DEPTH) {
    throw invalid(`Como máximo ${MAX_FOLDER_DEPTH} niveles de carpetas`);
  }
}

const folderTaken = 'Ya hay una carpeta con ese nombre en ese nivel';

export async function createFolder(
  viewer: NoteViewer,
  input: { name: string; parentId?: string | null },
) {
  requireHuman(viewer, manage);
  await checkParent(null, input.parentId ?? null);
  const [row] = await unique(folderTaken, () =>
    db
      .insert(noteFolders)
      .values({ name: input.name, parentId: input.parentId ?? null })
      .returning(),
  );
  return { id: row.id, name: row.name };
}

export async function updateFolder(
  viewer: NoteViewer,
  id: string,
  input: { name?: string; parentId?: string | null },
) {
  requireHuman(viewer, manage);
  if (input.parentId !== undefined) await checkParent(id, input.parentId);
  const [row] = await unique(folderTaken, () =>
    db
      .update(noteFolders)
      .set({ name: input.name, parentId: input.parentId, updatedAt: new Date() })
      .where(eq(noteFolders.id, id))
      .returning(),
  );
  if (!row) throw missing();
  return { id: row.id, name: row.name };
}

/** Its notes stay, without a folder. */
export async function deleteFolder(viewer: NoteViewer, id: string) {
  requireHuman(viewer, manage);
  const [child] = await db
    .select({ id: noteFolders.id })
    .from(noteFolders)
    .where(eq(noteFolders.parentId, id))
    .limit(1);
  if (child) throw conflict('Borra o mueve antes sus subcarpetas');

  const rows = await db.delete(noteFolders).where(eq(noteFolders.id, id)).returning();
  if (rows.length === 0) throw missing();
}

const categoryTaken = 'Ya hay una categoría con ese nombre';

export async function createCategory(
  viewer: NoteViewer,
  input: { name: string; sortOrder?: number },
) {
  requireHuman(viewer, manage);
  const slug = slugifyTag(input.name);
  if (!slug) throw invalid('Nombre no válido');
  const [row] = await unique(categoryTaken, () =>
    db
      .insert(noteCategories)
      .values({ name: input.name, slug, sortOrder: input.sortOrder ?? 100 })
      .returning(),
  );
  return { id: row.id, slug: row.slug, name: row.name };
}

export async function updateCategory(
  viewer: NoteViewer,
  id: string,
  input: { name?: string; sortOrder?: number },
) {
  requireHuman(viewer, manage);
  const [row] = await unique(categoryTaken, () =>
    db
      .update(noteCategories)
      .set({ name: input.name, sortOrder: input.sortOrder, updatedAt: new Date() })
      .where(eq(noteCategories.id, id))
      .returning(),
  );
  if (!row) throw missing();
  return { id: row.id, slug: row.slug, name: row.name };
}

export async function deleteCategory(viewer: NoteViewer, id: string) {
  requireHuman(viewer, manage);
  const rows = await db.delete(noteCategories).where(eq(noteCategories.id, id)).returning();
  if (rows.length === 0) throw missing();
}

/** A spelling belongs to one tag only, as its name or as an alias. */
async function assertSpellingsFree(names: string[], tagId: string | null) {
  const slugs = names.map(slugifyTag);
  if (slugs.length === 0) return;

  const [tag] = await db
    .select({ name: noteTags.name })
    .from(noteTags)
    .where(
      and(inArray(noteTags.slug, slugs), tagId ? ne(noteTags.id, tagId) : undefined),
    )
    .limit(1);
  const [alias] = await db
    .select({ name: noteTagAliases.name })
    .from(noteTagAliases)
    .where(
      and(
        inArray(noteTagAliases.slug, slugs),
        tagId ? ne(noteTagAliases.tagId, tagId) : undefined,
      ),
    )
    .limit(1);

  const clash = tag ?? alias;
  if (clash) throw conflict(`«${clash.name}» ya es una etiqueta o un alias`);
}

export async function saveTag(
  viewer: NoteViewer,
  id: string | null,
  input: { name?: string; aliases?: string[] },
) {
  requireHuman(viewer, manage);
  const name = input.name === undefined ? undefined : uniqueTagNames([input.name])[0];
  const aliases = input.aliases && uniqueTagNames(input.aliases);
  await assertSpellingsFree([...(name ? [name] : []), ...(aliases ?? [])], id);

  return unique('Esa etiqueta o alias ya existe', () =>
    db.transaction(async (tx) => {
      const [row] = id
        ? await tx
            .update(noteTags)
            .set(name ? { name, slug: slugifyTag(name) } : { id })
            .where(eq(noteTags.id, id))
            .returning()
        : await tx
            .insert(noteTags)
            .values({ name: name!, slug: slugifyTag(name!) })
            .returning();
      if (!row) throw missing();

      if (aliases) {
        await tx.delete(noteTagAliases).where(eq(noteTagAliases.tagId, row.id));
        const values = aliases
          .filter((alias) => slugifyTag(alias) !== row.slug)
          .map((alias) => ({ tagId: row.id, name: alias, slug: slugifyTag(alias) }));
        if (values.length > 0) await tx.insert(noteTagAliases).values(values);
      }

      return { id: row.id, name: row.name };
    }),
  );
}

export async function deleteTag(viewer: NoteViewer, id: string) {
  requireHuman(viewer, manage);
  const rows = await db.delete(noteTags).where(eq(noteTags.id, id)).returning();
  if (rows.length === 0) throw missing();
}

const templateTaken = 'Ya hay una plantilla con ese nombre';

export async function createTemplate(
  viewer: NoteViewer,
  input: { name: string; categoryId?: string | null; contentMd?: string },
) {
  requireHuman(viewer, manage);
  const [row] = await unique(templateTaken, () =>
    db.insert(noteTemplates).values(input).returning(),
  );
  return { id: row.id, name: row.name };
}

export async function updateTemplate(
  viewer: NoteViewer,
  id: string,
  input: { name?: string; categoryId?: string | null; contentMd?: string },
) {
  requireHuman(viewer, manage);
  const [row] = await unique(templateTaken, () =>
    db
      .update(noteTemplates)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(noteTemplates.id, id))
      .returning(),
  );
  if (!row) throw missing();
  return { id: row.id, name: row.name };
}

export async function deleteTemplate(viewer: NoteViewer, id: string) {
  requireHuman(viewer, manage);
  const rows = await db.delete(noteTemplates).where(eq(noteTemplates.id, id)).returning();
  if (rows.length === 0) throw missing();
}
