import 'server-only';

import { z } from 'zod';

import {
  NOTE_READ_SCOPES,
  NOTE_UPDATE_SCOPES,
  NOTE_WRITE_SCOPES,
} from '@/lib/agent-token';
import { agentActivityActor } from '@/lib/auth/agent';
import { logActivity } from '@/lib/domain/activity';
import { agentViewer } from '@/lib/domain/note-access';
import { getTemplate, listOrganization } from '@/lib/domain/note-organization';
import {
  appendToNote,
  createNote,
  getNote,
  getNoteByTitle,
  getNoteFeedback,
  getNoteHistory,
  listNotesPage,
  transitionNote,
  updateNote,
  upsertNoteByTitle,
} from '@/lib/domain/notes';
import { parseArgs, ToolError, type ToolContext, type ToolDefinition } from '@/lib/mcp/shared';
import { NOTE_STATUSES } from '@/lib/notes/lifecycle';
import type { NoteDetailDTO, NoteListItemDTO } from '@/lib/types';
import {
  expectedRevisionSchema,
  noteAppendSchema,
  noteCreateSchema,
  noteStatusSchema,
  noteUpdateSchema,
  noteUpsertSchema,
} from '@/lib/validation';

/**
 * The note tools. Every permission, state and revision rule is the domain's;
 * here there is only the shape of the answers, kept small on purpose: no tool
 * that lists returns bodies, and no write echoes one back.
 *
 * There is deliberately nothing to approve, export, delete or share with.
 */

const uuid = z.uuid();
const limit = z.coerce.number().int().min(1).max(100).default(20);
const offset = z.coerce.number().int().min(0).default(0);

const string = { type: 'string' };
const number = { type: 'number' };
const status = { type: 'string', enum: [...NOTE_STATUSES] };

function object(properties: Record<string, unknown>, required: string[] = []) {
  return {
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
    additionalProperties: false,
  };
}

const filterProperties = { folderId: string, category: string, tag: string };
const metadataProperties = {
  folderId: string,
  category: string,
  suggestedTags: { type: 'array', items: string },
};

const missing = (what: string) => new ToolError(`No existe la nota ${what}`, 'not_found');

function brief(detail: NoteDetailDTO) {
  const { note } = detail;
  return {
    id: note.id,
    title: note.title,
    status: note.status,
    revision: note.revision,
    version: note.version,
  };
}

function item(note: NoteListItemDTO) {
  return {
    id: note.id,
    title: note.title,
    status: note.status,
    revision: note.revision,
    author: note.authorName,
    version: note.version,
    ...(note.category ? { category: note.category.slug } : {}),
    ...(note.folderId ? { folderId: note.folderId } : {}),
    ...(note.tags.length > 0 ? { tags: note.tags } : {}),
    updatedAt: note.updatedAt,
    excerpt: note.excerpt,
  };
}

/** A note as read by an agent. `maxChars` pages the body of a long one. */
function full(detail: NoteDetailDTO, page: { offset: number; maxChars?: number }) {
  const { note, outgoing, backlinks, reviews } = detail;
  const end = page.maxChars ? page.offset + page.maxChars : note.contentMd.length;
  const truncated = page.offset > 0 || end < note.contentMd.length;

  return {
    note: {
      ...brief(detail),
      author: note.authorName,
      ...(note.originAuthor ? { originAuthor: note.originAuthor } : {}),
      ...(note.approvedVersion !== null ? { approvedVersion: note.approvedVersion } : {}),
      ...(detail.category ? { category: detail.category.slug } : {}),
      ...(detail.folder ? { folder: detail.folder } : {}),
      ...(detail.tags.length > 0 ? { tags: detail.tags.map((tag) => tag.name) } : {}),
      ...(note.suggestedTags.length > 0 ? { suggestedTags: note.suggestedTags } : {}),
      ...(note.projectId ? { projectId: note.projectId } : {}),
      ...(note.taskId ? { taskId: note.taskId } : {}),
      updatedAt: note.updatedAt,
      contentMd: note.contentMd.slice(page.offset, end),
    },
    // Replacing a body you only saw part of would lose the rest.
    ...(truncated
      ? { truncated: true, nextOffset: end < note.contentMd.length ? end : null }
      : {}),
    ...(outgoing.length > 0 ? { outgoing: outgoing.map((link) => link.title) } : {}),
    ...(backlinks.length > 0 ? { backlinks } : {}),
    ...(reviews.length > 0 ? { feedbackCount: reviews.length } : {}),
  };
}

async function record(
  ctx: ToolContext,
  action: string,
  detail: NoteDetailDTO,
  meta: Record<string, unknown> = {},
) {
  await logActivity({
    actor: agentActivityActor(ctx.actor),
    action,
    entityType: 'note',
    entityId: detail.note.id,
    meta: { title: detail.note.title, via: 'mcp', ...meta },
  });
}

const listArgs = z.object({
  q: z.string().trim().max(200).optional(),
  status: noteStatusSchema.optional(),
  projectId: uuid.optional(),
  authorType: z.enum(['human', 'agent', 'system']).optional(),
  authorId: uuid.optional(),
  folderId: uuid.optional(),
  category: z.string().trim().max(60).optional(),
  tag: z.string().trim().max(40).optional(),
  limit,
  offset,
});

const listNotesTool: ToolDefinition = {
  name: 'list_notes',
  description: 'Lista notas sin su contenido. Paginada.',
  inputSchema: object({
    status,
    projectId: string,
    authorType: { type: 'string', enum: ['human', 'agent', 'system'] },
    authorId: string,
    ...filterProperties,
    q: string,
    limit: number,
    offset: number,
  }),
  schema: listArgs,
  gatedAs: null,
  scope: NOTE_READ_SCOPES,
  compact: true,
  run: async (ctx: ToolContext, raw) => {
    const { q, limit, offset, ...filters } = parseArgs(listArgs, raw);
    const page = await listNotesPage(
      agentViewer(ctx.actor),
      { ...filters, search: q || undefined },
      limit,
      offset,
    );
    return { notes: page.notes.map(item), total: page.total, nextOffset: page.nextOffset };
  },
};

const searchArgs = z.object({
  query: z.string().trim().min(1).max(200),
  status: noteStatusSchema.optional(),
  projectId: uuid.optional(),
  folderId: uuid.optional(),
  category: z.string().trim().max(60).optional(),
  tag: z.string().trim().max(40).optional(),
  limit,
  offset,
});

const searchNotesTool: ToolDefinition = {
  name: 'search_notes',
  description: 'Busca en título y contenido; devuelve fragmentos por relevancia.',
  inputSchema: object(
    { query: string, status, projectId: string, ...filterProperties, limit: number, offset: number },
    ['query'],
  ),
  schema: searchArgs,
  gatedAs: null,
  scope: NOTE_READ_SCOPES,
  compact: true,
  run: async (ctx: ToolContext, raw) => {
    const { query, limit, offset, ...filters } = parseArgs(searchArgs, raw);
    const page = await listNotesPage(
      agentViewer(ctx.actor),
      { ...filters, search: query },
      limit,
      offset,
    );
    return { notes: page.notes.map(item), total: page.total, nextOffset: page.nextOffset };
  },
};

const bodyPage = {
  offset,
  maxChars: z.coerce.number().int().min(500).max(200_000).optional(),
};

const getArgs = z.object({ noteId: uuid, ...bodyPage });

const getNoteTool: ToolDefinition = {
  name: 'get_note',
  description: 'Lee una nota. maxChars/offset trocean las largas.',
  inputSchema: object({ noteId: string, maxChars: number, offset: number }, ['noteId']),
  schema: getArgs,
  gatedAs: null,
  scope: NOTE_READ_SCOPES,
  compact: true,
  run: async (ctx: ToolContext, raw) => {
    const { noteId, ...page } = parseArgs(getArgs, raw);
    const detail = await getNote(agentViewer(ctx.actor), noteId);
    if (!detail) throw missing(noteId);
    return full(detail, page);
  },
};

const byTitleArgs = z.object({ title: z.string().trim().min(1).max(200), ...bodyPage });

const getNoteByTitleTool: ToolDefinition = {
  name: 'get_note_by_title',
  description: 'Como get_note, por título.',
  inputSchema: object({ title: string, maxChars: number, offset: number }, ['title']),
  schema: byTitleArgs,
  gatedAs: null,
  scope: NOTE_READ_SCOPES,
  compact: true,
  run: async (ctx: ToolContext, raw) => {
    const { title, ...page } = parseArgs(byTitleArgs, raw);
    const detail = await getNoteByTitle(agentViewer(ctx.actor), title);
    if (!detail) throw missing(`«${title}»`);
    return full(detail, page);
  },
};

const createProperties = {
  title: string,
  contentMd: string,
  projectId: string,
  taskId: string,
  originAuthor: { type: 'string', description: 'Quién te encargó el texto, si no es tuyo.' },
  reason: string,
  ...metadataProperties,
};

const createNoteTool: ToolDefinition = {
  name: 'create_note',
  description: 'Crea una nota privada en borrador (Markdown).',
  inputSchema: object({ ...createProperties, template: string }, ['title']),
  schema: noteCreateSchema,
  gatedAs: null,
  scope: 'notes:create',
  compact: true,
  run: async (ctx: ToolContext, raw) => {
    const input = parseArgs(noteCreateSchema, raw);
    const detail = await createNote(
      agentViewer(ctx.actor),
      input,
      agentActivityActor(ctx.actor),
    );
    await record(ctx, 'note.created', detail);
    return { note: brief(detail), created: true };
  },
};

const updateArgs = noteUpdateSchema.extend({ noteId: uuid });

const updateNoteTool: ToolDefinition = {
  name: 'update_note',
  description: 'Reemplaza campos de una nota. Exige la revision leída.',
  inputSchema: object(
    {
      noteId: string,
      expectedRevision: number,
      title: string,
      contentMd: string,
      projectId: string,
      taskId: string,
      originAuthor: string,
      reason: string,
      ...metadataProperties,
    },
    ['noteId', 'expectedRevision'],
  ),
  schema: updateArgs,
  gatedAs: null,
  scope: NOTE_UPDATE_SCOPES,
  compact: true,
  run: async (ctx: ToolContext, raw) => {
    const { noteId, ...patch } = parseArgs(updateArgs, raw);
    const detail = await updateNote(
      agentViewer(ctx.actor),
      noteId,
      patch,
      agentActivityActor(ctx.actor),
    );
    if (!detail) throw missing(noteId);
    await record(ctx, 'note.updated', detail);
    return { note: brief(detail) };
  },
};

const appendNoteTool: ToolDefinition = {
  name: 'append_note',
  description: 'Añade al final de la nota con ese título (la crea si falta). Atómico.',
  inputSchema: object(
    {
      ...createProperties,
      separator: string,
      createIfMissing: { type: 'boolean' },
      expectedRevision: number,
    },
    ['title', 'contentMd'],
  ),
  schema: noteAppendSchema,
  gatedAs: null,
  scope: NOTE_WRITE_SCOPES,
  compact: true,
  run: async (ctx: ToolContext, raw) => {
    const input = parseArgs(noteAppendSchema, raw);
    const { detail, created } = await appendToNote(
      agentViewer(ctx.actor),
      input,
      agentActivityActor(ctx.actor),
    );
    await record(ctx, created ? 'note.created' : 'note.appended', detail, {
      chars: input.contentMd.length,
    });
    return { note: brief(detail), created };
  },
};

const upsertNoteTool: ToolDefinition = {
  name: 'upsert_note',
  description: 'Crea o reemplaza por título. Reemplazar exige expectedRevision.',
  inputSchema: object(
    { ...createProperties, createIfMissing: { type: 'boolean' }, expectedRevision: number },
    ['title', 'contentMd'],
  ),
  schema: noteUpsertSchema,
  gatedAs: null,
  scope: NOTE_WRITE_SCOPES,
  compact: true,
  run: async (ctx: ToolContext, raw) => {
    const input = parseArgs(noteUpsertSchema, raw);
    const { detail, created } = await upsertNoteByTitle(
      agentViewer(ctx.actor),
      input,
      agentActivityActor(ctx.actor),
    );
    await record(ctx, created ? 'note.created' : 'note.updated', detail, { upsert: true });
    return { note: brief(detail), created };
  },
};

const submitArgs = z.object({ noteId: uuid, expectedRevision: expectedRevisionSchema });

const submitNoteTool: ToolDefinition = {
  name: 'submit_note',
  description: 'Envía a revisión humana un borrador o una nota con cambios pedidos.',
  inputSchema: object({ noteId: string, expectedRevision: number }, [
    'noteId',
    'expectedRevision',
  ]),
  schema: submitArgs,
  gatedAs: null,
  scope: 'notes:submit',
  compact: true,
  run: async (ctx: ToolContext, raw) => {
    const { noteId, expectedRevision } = parseArgs(submitArgs, raw);
    const detail = await transitionNote(agentViewer(ctx.actor), noteId, {
      action: 'submit',
      expectedRevision,
    });
    if (!detail) throw missing(noteId);
    await record(ctx, 'note.submit', detail, { version: detail.note.version });
    return { note: brief(detail) };
  },
};

const feedbackArgs = z.object({ noteId: uuid, limit, offset });

const getNoteFeedbackTool: ToolDefinition = {
  name: 'get_note_feedback',
  description: 'Estado de la nota y comentarios de revisión, recientes primero.',
  inputSchema: object({ noteId: string, limit: number, offset: number }, ['noteId']),
  schema: feedbackArgs,
  gatedAs: null,
  scope: NOTE_READ_SCOPES,
  compact: true,
  run: async (ctx: ToolContext, raw) => {
    const { noteId, ...page } = parseArgs(feedbackArgs, raw);
    const feedback = await getNoteFeedback(agentViewer(ctx.actor), noteId, page);
    if (!feedback) throw missing(noteId);
    return feedback;
  },
};

const historyArgs = z.object({
  noteId: uuid,
  version: z.coerce.number().int().min(1).optional(),
  limit,
  offset,
});

const getNoteHistoryTool: ToolDefinition = {
  name: 'get_note_history',
  description: 'Versiones de una nota. Con version devuelve su contenido.',
  inputSchema: object({ noteId: string, version: number, limit: number, offset: number }, [
    'noteId',
  ]),
  schema: historyArgs,
  gatedAs: null,
  scope: 'notes:history',
  compact: true,
  run: async (ctx: ToolContext, raw) => {
    const { noteId, ...query } = parseArgs(historyArgs, raw);
    const history = await getNoteHistory(agentViewer(ctx.actor), noteId, query);
    if (!history) throw missing(noteId);
    return history;
  },
};

const OPTION_KINDS = ['folders', 'categories', 'tags', 'templates'] as const;
const optionsArgs = z.object({ kind: z.enum(OPTION_KINDS) });

const listNoteOptionsTool: ToolDefinition = {
  name: 'list_note_options',
  description: 'Carpetas, categorías, etiquetas o plantillas que puedes usar.',
  inputSchema: object({ kind: { type: 'string', enum: [...OPTION_KINDS] } }, ['kind']),
  schema: optionsArgs,
  gatedAs: null,
  scope: [...NOTE_READ_SCOPES, 'notes:create'],
  compact: true,
  run: async (ctx: ToolContext, raw) => {
    const { kind } = parseArgs(optionsArgs, raw);
    const all = await listOrganization(agentViewer(ctx.actor));
    if (kind === 'folders') return { folders: all.folders.map(({ id, path }) => ({ id, path })) };
    if (kind === 'categories') {
      return { categories: all.categories.map(({ slug, name }) => ({ slug, name })) };
    }
    if (kind === 'tags') {
      return {
        tags: all.tags.map(({ name, aliases }) => (aliases.length ? { name, aliases } : name)),
      };
    }
    const slugs = new Map(all.categories.map((category) => [category.id, category.slug]));
    return {
      templates: all.templates.map(({ id, name, categoryId }) => ({
        id,
        name,
        category: categoryId ? slugs.get(categoryId) : null,
      })),
    };
  },
};

const templateArgs = z.object({ template: z.string().trim().min(1).max(120) });

const getNoteTemplateTool: ToolDefinition = {
  name: 'get_note_template',
  description: 'El Markdown de una plantilla, por id o nombre.',
  inputSchema: object({ template: string }, ['template']),
  schema: templateArgs,
  gatedAs: null,
  scope: [...NOTE_READ_SCOPES, 'notes:create'],
  compact: true,
  run: async (ctx: ToolContext, raw) => {
    const { template } = parseArgs(templateArgs, raw);
    const found = await getTemplate(template);
    if (!found) throw new ToolError('La plantilla no existe', 'not_found');
    return { id: found.id, name: found.name, contentMd: found.contentMd };
  },
};

export const NOTE_TOOLS: ToolDefinition[] = [
  listNotesTool,
  searchNotesTool,
  getNoteTool,
  getNoteByTitleTool,
  createNoteTool,
  updateNoteTool,
  appendNoteTool,
  upsertNoteTool,
  submitNoteTool,
  getNoteFeedbackTool,
  getNoteHistoryTool,
  listNoteOptionsTool,
  getNoteTemplateTool,
];
