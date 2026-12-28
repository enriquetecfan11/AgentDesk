/** What the vault APIs accept. No database, so the API docs can import it. */
import { z } from 'zod';

export const vaultIdSchema = z.enum(['main', 'discarded']);
const path = z.string().min(1).max(500);
const content = z
  .string()
  .max(1_000_000)
  .refine((value) => !value.includes('\u0000'), 'El texto no puede contener bytes nulos')
  .refine((value) => new TextEncoder().encode(value).length <= 1_000_000, 'El archivo supera 1 MB');
const hash = z.string().regex(/^[0-9a-f]{64}$/);

export const vaultOperationSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('create'), vault: vaultIdSchema, path, content: content.default('') }),
  z.object({ op: z.literal('write'), vault: vaultIdSchema, path, content, baseHash: hash }),
  z.object({ op: z.literal('mkdir'), vault: vaultIdSchema, path }),
  z.object({
    op: z.literal('move'),
    vault: vaultIdSchema,
    path,
    to: path,
    /** Required for a file: the content the person was looking at. */
    baseHash: hash.optional(),
  }),
  z.object({
    op: z.literal('delete'),
    vault: vaultIdSchema,
    path,
    baseHash: hash.optional(),
    confirm: z.literal(true, 'Confirma la eliminación'),
  }),
]);

export const vaultAccessSchema = z.object({
  visibility: z.enum(['private', 'shared', 'workspace']),
  shares: z
    .array(z.object({ agentId: z.uuid(), canWrite: z.boolean() }))
    .max(100)
    .default([]),
});

export const vaultSearchSchema = z.object({
  q: z.string().trim().max(200).optional(),
  vault: vaultIdSchema.optional(),
  tag: z.string().trim().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export const vaultProposalSchema = z
  .object({
    action: z.enum(['create', 'update']),
    content,
    reason: z.string().trim().max(500).optional(),
    /** For `create`. */
    vault: vaultIdSchema.optional(),
    path: path.optional(),
    /** For `update`: the file and the hash that was read. */
    fileId: z.uuid().optional(),
    baseHash: hash.optional(),
  })
  .refine(
    (value) =>
      value.action === 'create'
        ? value.vault && value.path
        : value.fileId && value.baseHash,
    'Para crear indica vault y path; para modificar, fileId y baseHash',
  );

export const vaultDecisionSchema = z.object({ decision: z.enum(['approve', 'reject']) });

export type VaultOperation = z.infer<typeof vaultOperationSchema>;
export type VaultAccessInput = z.infer<typeof vaultAccessSchema>;
export type VaultSearchInput = z.infer<typeof vaultSearchSchema>;
export type VaultProposalInput = z.infer<typeof vaultProposalSchema>;
