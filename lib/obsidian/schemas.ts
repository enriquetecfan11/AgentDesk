/** What the human API accepts. No database, so the API docs can import it. */
import { z } from 'zod';

import { NOTE_REVISION_MAX } from './limits';

const vault = z.enum(['main', 'discarded']);
const path = z.string().min(1).max(500);
const revision = z.number().int().min(1).max(NOTE_REVISION_MAX);

export const settingsSchema = z
  .object({
    enabled: z.boolean(),
    scanIntervalSeconds: z.number().int().min(15).max(3600),
    mainDefaultDir: z.string().max(400),
    discardedDefaultDir: z.string().max(400),
  })
  .partial();

export const ruleSchema = z.object({
  vault,
  directory: z.string().max(400),
  folderId: z.uuid().nullish(),
  categoryId: z.uuid().nullish(),
  tagId: z.uuid().nullish(),
});

export const ruleMoveSchema = z.object({ direction: z.enum(['up', 'down']) });

export const vaultJobSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('scan') }),
  z.object({ type: z.literal('adopt'), vault, path }),
]);

export const noteSyncSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('export'),
    vault,
    path,
    expectedRevision: revision,
    move: z.boolean().default(false),
  }),
  z.object({ action: z.literal('sync') }),
  z.object({ action: z.literal('link'), vault, path }),
  z.object({
    action: z.literal('resolve'),
    keep: z.enum(['agentdesk', 'file']),
    expectedRevision: revision,
    externalHash: z.string().regex(/^[0-9a-f]{64}$/),
  }),
]);

export type SettingsInput = z.infer<typeof settingsSchema>;
export type RuleInput = z.infer<typeof ruleSchema>;
export type NoteSyncInput = z.infer<typeof noteSyncSchema>;
export type ExportInput = Extract<NoteSyncInput, { action: 'export' }>;
