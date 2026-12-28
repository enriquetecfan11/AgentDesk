import { z } from 'zod';

import { isValidMimeType } from '@/lib/mime';

import { isAgentScope, NOTE_SCOPES } from '@/lib/agent-token';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@/lib/constants';
import { slugifyTag } from '@/lib/notes/tags';
import { NOTE_ACTIONS, NOTE_STATUSES } from '@/lib/notes/lifecycle';
import { parseRecurrence } from '@/lib/recurrence';
import { isWebhookPattern } from '@/lib/webhook';

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

const email = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(254)
  .refine((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), {
    message: 'Introduce un email válido',
  });

const password = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres`)
  .max(PASSWORD_MAX_LENGTH, `La contraseña no puede superar ${PASSWORD_MAX_LENGTH} caracteres`);

export const setupSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio').max(100),
  email,
  password,
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'La contraseña es obligatoria').max(PASSWORD_MAX_LENGTH),
});

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

export const projectStatusSchema = z.enum(['active', 'paused', 'completed', 'archived']);
export const taskStatusSchema = z.enum([
  'backlog',
  'todo',
  'in_progress',
  'review',
  'done',
  'cancelled',
]);
export const taskPrioritySchema = z.enum(['none', 'low', 'normal', 'high', 'urgent']);
export const taskAutonomySchema = z.enum([
  'suggest_only',
  'do_with_approval',
  'autonomous_low_risk',
]);

export const projectCreateSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio').max(120),
  identifier: z
    .string()
    .trim()
    .toUpperCase()
    .min(1)
    .max(6)
    .regex(/^[A-Z0-9]+$/, 'Solo letras y números')
    .nullish(),
  description: z.string().trim().max(5000).nullish(),
  status: projectStatusSchema.default('active'),
  color: z.string().trim().max(32).nullish(),
  targetDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato esperado: AAAA-MM-DD')
    .nullish(),
});

export const milestoneSchema = z.object({
  title: z.string().trim().min(1).max(200),
  done: z.boolean(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullish(),
});

/**
 * `.partial()` does not undo a `.default()`.
 *
 * It makes the key optional on the way *in*, but zod still injects the default
 * on the way *out* — so a PATCH that only carried one field came back with
 * `status` and `priority` filled in, and the update applied them. Renaming a
 * task reset its priority. Every field with a default is therefore re-declared
 * here without one, so an absent field stays absent.
 */
export const projectUpdateSchema = projectCreateSchema.partial().extend({
  status: projectStatusSchema.optional(),
  milestones: z.array(milestoneSchema).max(50).nullish(),
});

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato esperado: AAAA-MM-DD')
  .nullish();

const timeOfDay = z
  .string()
  .regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Formato esperado: HH:MM')
  .nullish();

/**
 * Stored as an RRULE fragment. Anything the engine cannot execute is rejected
 * here rather than silently ignored when the task is completed.
 */
const recurrence = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine((value) => parseRecurrence(value) !== null, {
    message: 'Regla de recurrencia no válida',
  })
  .nullish();

export const taskCreateSchema = z.object({
  title: z.string().trim().min(1, 'El título es obligatorio').max(500),
  description: z.string().max(20000).nullish(),
  status: taskStatusSchema.default('todo'),
  priority: taskPrioritySchema.default('none'),
  projectId: z.uuid().nullish(),
  parentTaskId: z.uuid().nullish(),
  assigneeType: z.enum(['human', 'agent']).nullish(),
  assigneeId: z.uuid().nullish(),
  dueDate: dateOnly,
  dueTime: timeOfDay,
  recurrence,
  // Optional on the way in: the column defaults to `do_with_approval`, so
  // existing callers (quick capture, the MCP tools) need not know about it.
  autonomy: taskAutonomySchema.optional(),
  labelIds: z.array(z.uuid()).max(20).optional(),
});

/** See the note on `projectUpdateSchema`: the defaults have to go. */
export const taskUpdateSchema = taskCreateSchema.partial().omit({ labelIds: true }).extend({
  status: taskStatusSchema.optional(),
  priority: taskPrioritySchema.optional(),
  sortOrder: z.number().optional(),
});

export const taskMoveSchema = z.object({
  status: taskStatusSchema,
  sortOrder: z.number(),
});

export const taskLabelsSchema = z.object({
  labelIds: z.array(z.uuid()).max(20),
});

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

export const labelCreateSchema = z.object({
  name: z.string().trim().min(1).max(50),
  color: z.string().trim().max(32).nullish(),
});

// ---------------------------------------------------------------------------
// Quick capture
// ---------------------------------------------------------------------------

export const captureSchema = z.object({
  text: z.string().trim().min(1, 'Escribe algo que capturar').max(2000),
  /** Used only when the text itself has no `#project`. */
  projectId: z.uuid().nullish(),
});

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

export const NOTE_CONTENT_MAX = 200_000;

/** The title is the identity of a note: every write path validates it once. */
export const noteTitleSchema = z.string().trim().min(1, 'El título es obligatorio').max(200);

export const noteAuthorTypeSchema = z.enum(['human', 'agent', 'system']);

/** The `revision` the writer read. A stale one is refused with 409. */
export const expectedRevisionSchema = z.number().int().min(1);
const changeReason = z.string().trim().max(500).nullish();
const originAuthor = z.string().trim().min(1).max(120).nullish();

export const noteTransitionSchema = z.object({
  action: z.enum(NOTE_ACTIONS),
  expectedRevision: expectedRevisionSchema,
  comment: z.string().trim().max(4000).nullish(),
});

export const noteSubmitSchema = z.object({ expectedRevision: expectedRevisionSchema });

export const noteCommentSchema = z.object({
  body: z.string().trim().min(1, 'El comentario está vacío').max(4000),
});

const tagName = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .refine((value) => slugifyTag(value).length > 0, { message: 'Etiqueta no válida' });

/** Where a note sits. Anyone who may write it can set these. */
const noteMetadata = {
  folderId: z.uuid().nullish(),
  /** Category slug; `null` removes it. */
  category: z.string().trim().min(1).max(60).nullish(),
  suggestedTags: z.array(tagName).max(10).optional(),
};

/** Real tags: only a person sets them. */
const tags = z.array(tagName).max(20).optional();

export const noteCreateSchema = z.object({
  ...noteMetadata,
  tags,
  /** Template id or name: fills the body when it is empty. */
  template: z.string().trim().min(1).max(120).optional(),
  originAuthor,
  reason: changeReason,
  title: noteTitleSchema,
  contentMd: z.string().max(NOTE_CONTENT_MAX).default(''),
  projectId: z.uuid().nullish(),
  taskId: z.uuid().nullish(),
});

export const noteUpdateSchema = z.object({
  ...noteMetadata,
  tags,
  expectedRevision: expectedRevisionSchema,
  reason: changeReason,
  title: noteTitleSchema.optional(),
  contentMd: z.string().max(NOTE_CONTENT_MAX).optional(),
  projectId: z.uuid().nullish(),
  taskId: z.uuid().nullish(),
  originAuthor,
});

/**
 * Adds markdown to the end of a note, creating it when it does not exist.
 *
 * `separator` is what goes between the old body and the new one; the default
 * keeps blocks apart without leaving a growing pile of blank lines.
 */
export const noteAppendSchema = z.object({
  ...noteMetadata,
  title: noteTitleSchema,
  contentMd: z.string().min(1, 'Hay que añadir algo de contenido').max(NOTE_CONTENT_MAX),
  separator: z.string().max(20).default('\n\n'),
  projectId: z.uuid().nullish(),
  taskId: z.uuid().nullish(),
  createIfMissing: z.boolean().default(true),
  /** Optional: an append never overwrites. */
  expectedRevision: expectedRevisionSchema.optional(),
  originAuthor,
  reason: changeReason,
});

/**
 * Create-or-replace addressed by title, which is how an agent thinks about a
 * note ("the daily log", "the deployment status") without knowing its id.
 *
 * Replacing an existing note requires `expectedRevision`.
 */
export const noteUpsertSchema = z.object({
  ...noteMetadata,
  title: noteTitleSchema,
  /** Required: PUT replaces the whole body, so the empty note is explicit. */
  contentMd: z.string().max(NOTE_CONTENT_MAX),
  projectId: z.uuid().nullish(),
  taskId: z.uuid().nullish(),
  createIfMissing: z.boolean().default(true),
  expectedRevision: expectedRevisionSchema.optional(),
  originAuthor,
  reason: changeReason,
});

/** Filters and paging shared by the human and the agent listings. */
export const noteStatusSchema = z.enum(NOTE_STATUSES);

export const noteSearchQuerySchema = z.object({
  folderId: z.uuid().optional(),
  /** Category slug. */
  category: z.string().trim().min(1).max(60).optional(),
  tag: z.string().trim().min(1).max(40).optional(),
  q: z.string().trim().min(1, 'Falta el texto a buscar').max(200),
  status: noteStatusSchema.optional(),
  projectId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export const notePageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
  version: z.coerce.number().int().min(1).optional(),
});

export const noteListQuerySchema = z.object({
  folderId: z.uuid().optional(),
  /** Category slug. */
  category: z.string().trim().min(1).max(60).optional(),
  tag: z.string().trim().min(1).max(40).optional(),
  /** Agent group (ecosystem) of the authoring agent. */
  groupId: z.uuid().optional(),
  /** `1`: only what waits for review. */
  review: z.enum(['1']).optional(),
  status: noteStatusSchema.optional(),
  q: z.string().trim().max(200).optional(),
  projectId: z.uuid().optional(),
  authorType: noteAuthorTypeSchema.optional(),
  authorId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
});

/**
 * Import of a whole vault at once.
 *
 * The files travel as JSON rather than as a ZIP: the browser can read a
 * multi-file selection with `FileReader` and the server stays free of an
 * unzip implementation and of the decompression-bomb surface that comes
 * with it.
 */
export const noteImportSchema = z.object({
  files: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(300),
        content: z.string().max(NOTE_CONTENT_MAX),
      }),
    )
    .min(1, 'Selecciona al menos un archivo .md')
    .max(1000),
  /** Existing notes with the same title are overwritten instead of skipped. */
  overwrite: z.boolean().default(false),
});

// ---------------------------------------------------------------------------
// Agents
// ---------------------------------------------------------------------------

export const agentGroupCreateSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio').max(60),
});

export const agentGroupUpdateSchema = z.object({
  name: agentGroupCreateSchema.shape.name.optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
});

export const noteVisibilitySchema = z.enum(['private', 'shared', 'workspace']);

const organisationName = z.string().trim().min(1, 'El nombre es obligatorio').max(80);

export const noteFolderSchema = z.object({
  name: organisationName.refine((value) => !value.includes('/'), { message: 'Sin «/»' }),
  parentId: z.uuid().nullish(),
});
export const noteCategorySchema = z.object({
  name: organisationName,
  sortOrder: z.number().int().min(0).max(10_000).optional(),
});
export const noteTagSchema = z.object({
  name: tagName,
  aliases: z.array(tagName).max(20).optional(),
});
export const noteTemplateSchema = z.object({
  name: organisationName,
  categoryId: z.uuid().nullish(),
  contentMd: z.string().max(NOTE_CONTENT_MAX).default(''),
});

export const noteAccessSchema = z.object({
  expectedRevision: z.number().int().min(1),
  visibility: noteVisibilitySchema,
  shares: z
    .array(z.object({ agentId: z.uuid(), canWrite: z.boolean() }))
    .max(200)
    .refine((shares) => new Set(shares.map((share) => share.agentId)).size === shares.length, {
      message: 'Hay un agente repetido',
    }),
});

export const agentCreateSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio').max(120),
  groupId: z.uuid().nullish(),
  platform: z.string().trim().max(60).nullish(),
  directAccess: z.boolean().default(false),
  notePermissions: z.array(z.enum(NOTE_SCOPES)).optional(),
  description: z.string().trim().max(2000).nullish(),
  capabilities: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  status: z.enum(['active', 'paused', 'archived']).default('active'),
});

/** See the note on `projectUpdateSchema`. */
export const agentUpdateSchema = agentCreateSchema.partial().extend({
  directAccess: z.boolean().optional(),
  status: z.enum(['active', 'paused', 'archived']).optional(),
});

/** `null` means "never expires". */
const expiresAt = z.iso.datetime({ offset: true }).nullish();

export const tokenCreateSchema = z.object({
  name: z.string().trim().min(1).max(80).default('default'),
  scopes: z
    .array(z.string().trim().min(1).max(40))
    .min(1, 'Elige al menos un scope')
    .max(40)
    .refine((values) => values.every((value) => isAgentScope(value) || value === '*'), {
      message: 'Hay un scope desconocido',
    }),
  expiresAt,
});

// ---------------------------------------------------------------------------
// Delegations
// ---------------------------------------------------------------------------

export const delegationCreateSchema = z.object({
  toAgentId: z.uuid(),
  title: z.string().trim().min(1, 'El título es obligatorio').max(300),
  instructions: z.string().trim().max(20000).nullish(),
  taskId: z.uuid().nullish(),
  requiresApproval: z.boolean().default(false),
});

export const delegationUpdateSchema = z.object({
  status: z.enum([
    'pending',
    'accepted',
    'in_progress',
    'completed',
    'failed',
    'rejected',
    'cancelled',
  ]),
  /** Appended to the delegation as an activity entry. */
  note: z.string().trim().max(4000).nullish(),
});

/** The human side only approves or cancels; doing the work is the agent's job. */
export const delegationReviewSchema = z.object({
  action: z.enum(['approve', 'cancel']),
});

// ---------------------------------------------------------------------------
// Approvals
// ---------------------------------------------------------------------------

/**
 * What an agent sends when it wants to do something it is not allowed to do
 * alone. `tool` is free text because most of what needs approving happens
 * outside AgentDesk: `shell.run`, `email.send`, `host.delete`.
 */
export const approvalRequestSchema = z.object({
  taskId: z.uuid(),
  tool: z
    .string()
    .trim()
    .min(1, 'Di qué herramienta quieres usar')
    .max(120)
    .regex(/^[a-z0-9_.:-]+$/i, 'El nombre de la herramienta solo admite letras, números, . _ : y -'),
  title: z.string().trim().min(1, 'El título es obligatorio').max(300),
  summary: z.string().trim().max(20_000).nullish(),
  /** The exact arguments. Stored and shown verbatim. */
  payload: z.record(z.string(), z.unknown()).default({}),
  runId: z.uuid().nullish(),
  /** Lets a retry after a timeout reuse the request instead of opening a second. */
  idempotencyKey: z.string().trim().min(1).max(200).nullish(),
});

/**
 * The human decision.
 *
 * `payload` is the edited arguments: present only when you changed them, so
 * the original is never lost. `reason` is the rejection motive or the answer
 * to a question, and the agent receives it either way.
 */
export const approvalDecisionSchema = z
  .object({
    action: z.enum(['approve', 'reject', 'cancel']),
    payload: z.record(z.string(), z.unknown()).optional(),
    reason: z.string().trim().max(20_000).nullish(),
  })
  .refine((value) => value.action !== 'reject' || Boolean(value.reason?.trim()), {
    // A rejection the agent cannot act on is a dead end: it retries the same
    // thing and gets stopped again.
    message: 'Un rechazo necesita un motivo: el agente lo recibe y actúa en consecuencia',
    path: ['reason'],
  });

// ---------------------------------------------------------------------------
// Runs
// ---------------------------------------------------------------------------

export const runCreateSchema = z.object({
  agentId: z.uuid().nullish(),
  taskId: z.uuid().nullish(),
  delegationId: z.uuid().nullish(),
  input: z.unknown().nullish(),
  status: z.enum(['queued', 'running']).default('queued'),
});

export const runUpdateSchema = z.object({
  status: z.enum(['queued', 'running', 'succeeded', 'failed', 'cancelled']).optional(),
  output: z.string().max(200_000).nullish(),
  error: z.string().max(20000).nullish(),
  costUsd: z.number().min(0).max(100_000).nullish(),
  input: z.unknown().nullish(),
});

export const runLogCreateSchema = z.object({
  level: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  message: z.string().min(1).max(20_000),
});

/** Logs are usually sent in bursts, so the endpoint also takes a batch. */
export const runLogBatchSchema = z.object({
  logs: z.array(runLogCreateSchema).min(1).max(500),
});

const ARTIFACT_MAX_BASE64 = 8_000_000;

export const artifactCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(255),
    kind: z.enum(['file', 'text', 'url']).default('text'),
    mimeType: z
      .string()
      .trim()
      .max(120)
      .refine((value) => value === '' || isValidMimeType(value), 'Tipo MIME no válido')
      .nullish(),
    /** Inline body for `kind = 'text'` or `kind = 'url'`. */
    content: z.string().max(200_000).nullish(),
    /** Base64 body for `kind = 'file'`. */
    contentBase64: z.string().max(ARTIFACT_MAX_BASE64).nullish(),
    runId: z.uuid().nullish(),
    taskId: z.uuid().nullish(),
  })
  .refine(
    (value) => value.kind !== 'file' || Boolean(value.contentBase64),
    { message: 'Un artefacto de tipo file necesita contentBase64', path: ['contentBase64'] },
  )
  .refine((value) => value.kind !== 'text' || value.content !== undefined, {
    message: 'Un artefacto de tipo text necesita content',
    path: ['content'],
  });

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

export const commentCreateSchema = z.object({
  body: z.string().trim().min(1, 'El comentario no puede estar vacío').max(20_000),
});

// ---------------------------------------------------------------------------
// Webhooks
// ---------------------------------------------------------------------------

const webhookUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((value) => /^https?:\/\/[^\s]+$/i.test(value), {
    message: 'La URL debe empezar por http:// o https://',
  });

export const webhookCreateSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio').max(120),
  url: webhookUrl,
  events: z
    .array(z.string().trim().min(1).max(60))
    .min(1, 'Suscríbete al menos a un evento')
    .max(20)
    .refine((values) => values.every((value) => isWebhookPattern(value)), {
      message: 'Hay un evento desconocido',
    }),
  active: z.boolean().default(true),
});

/** See the note on `projectUpdateSchema`. */
export const webhookUpdateSchema = webhookCreateSchema.partial().extend({
  active: z.boolean().optional(),
  /** Issues a new secret and invalidates the one the receiver knows. */
  rotateSecret: z.boolean().optional(),
});

// ---------------------------------------------------------------------------
// Inferred input types
// ---------------------------------------------------------------------------

export type SetupInput = z.infer<typeof setupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ProjectCreateInput = z.infer<typeof projectCreateSchema>;
export type ProjectUpdateInput = z.infer<typeof projectUpdateSchema>;
export type TaskCreateInput = z.infer<typeof taskCreateSchema>;
export type TaskUpdateInput = z.infer<typeof taskUpdateSchema>;
export type LabelCreateInput = z.infer<typeof labelCreateSchema>;
export type CaptureInput = z.infer<typeof captureSchema>;
export type NoteCreateInput = z.infer<typeof noteCreateSchema>;
export type NoteUpdateInput = z.infer<typeof noteUpdateSchema>;
export type NoteAppendInput = z.infer<typeof noteAppendSchema>;
export type NoteUpsertInput = z.infer<typeof noteUpsertSchema>;
export type NoteListQuery = z.infer<typeof noteListQuerySchema>;
export type NoteImportInput = z.infer<typeof noteImportSchema>;
export type AgentGroupCreateInput = z.infer<typeof agentGroupCreateSchema>;
export type AgentGroupUpdateInput = z.infer<typeof agentGroupUpdateSchema>;
export type NoteTransitionInput = z.infer<typeof noteTransitionSchema>;
export type NoteAccessInput = z.infer<typeof noteAccessSchema>;
export type AgentCreateInput = z.infer<typeof agentCreateSchema>;
export type AgentUpdateInput = z.infer<typeof agentUpdateSchema>;
export type TokenCreateInput = z.infer<typeof tokenCreateSchema>;
export type ApprovalRequestInput = z.infer<typeof approvalRequestSchema>;
export type ApprovalDecisionInput = z.infer<typeof approvalDecisionSchema>;
export type DelegationCreateInput = z.infer<typeof delegationCreateSchema>;
export type DelegationUpdateInput = z.infer<typeof delegationUpdateSchema>;
export type RunCreateInput = z.infer<typeof runCreateSchema>;
export type RunUpdateInput = z.infer<typeof runUpdateSchema>;
export type RunLogCreateInput = z.infer<typeof runLogCreateSchema>;
export type ArtifactCreateInput = z.infer<typeof artifactCreateSchema>;
export type CommentCreateInput = z.infer<typeof commentCreateSchema>;
export type WebhookCreateInput = z.infer<typeof webhookCreateSchema>;
export type WebhookUpdateInput = z.infer<typeof webhookUpdateSchema>;

export { taskStatusSchema as taskStatus, taskPrioritySchema as taskPriority };
