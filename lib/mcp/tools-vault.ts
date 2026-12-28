import 'server-only';

import { z } from 'zod';

import { NOTE_READ_SCOPES, NOTE_WRITE_SCOPES } from '@/lib/agent-token';
import { agentViewer } from '@/lib/domain/note-access';
import { createProposal, getFile, listProposals, searchFiles } from '@/lib/domain/vault';
import { parseArgs, type ToolContext, type ToolDefinition } from '@/lib/mcp/shared';
import { vaultProposalSchema, vaultSearchSchema } from '@/lib/vault/schemas';

/**
 * The vault tools. Permissions are the domain's. There is nothing to approve,
 * move, delete or share with: an agent reads and proposes.
 */

const string = { type: 'string' };
const number = { type: 'number' };
const vault = { type: 'string', enum: ['main', 'discarded'] };

function object(properties: Record<string, unknown>, required: string[] = []) {
  return {
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
    additionalProperties: false,
  };
}

const searchTool: ToolDefinition = {
  name: 'search_vault_files',
  description: 'Busca notas Markdown de los vaults que puedes leer. Sin contenido completo. Paginada.',
  inputSchema: object({ q: string, vault, tag: string, limit: number, offset: number }),
  schema: vaultSearchSchema,
  gatedAs: null,
  scope: NOTE_READ_SCOPES,
  compact: true,
  run: (ctx: ToolContext, raw) =>
    searchFiles(agentViewer(ctx.actor), parseArgs(vaultSearchSchema, raw)),
};

const getArgs = z.object({ fileId: z.uuid() });

const getTool: ToolDefinition = {
  name: 'get_vault_file',
  description:
    'Lee un archivo de un vault: contenido, hash, frontmatter, etiquetas, enlaces y backlinks.',
  inputSchema: object({ fileId: string }, ['fileId']),
  schema: getArgs,
  gatedAs: null,
  scope: NOTE_READ_SCOPES,
  compact: true,
  run: async (ctx: ToolContext, raw) => {
    const { shares: _shares, note: _note, ...file } = await getFile(
      agentViewer(ctx.actor),
      parseArgs(getArgs, raw).fileId,
    );
    return file;
  },
};

const proposeTool: ToolDefinition = {
  name: 'propose_vault_change',
  description:
    'Propone crear (vault, path) o reemplazar (fileId, baseHash) un archivo Markdown. No escribe nada: una persona lo aprueba. content es el archivo completo, frontmatter incluido.',
  inputSchema: object(
    {
      action: { type: 'string', enum: ['create', 'update'] },
      content: string,
      reason: string,
      vault,
      path: string,
      fileId: string,
      baseHash: string,
    },
    ['action', 'content'],
  ),
  schema: vaultProposalSchema,
  // The approval is the proposal itself.
  gatedAs: null,
  scope: NOTE_WRITE_SCOPES,
  compact: true,
  run: async (ctx: ToolContext, raw) => {
    const proposal = await createProposal(
      agentViewer(ctx.actor),
      parseArgs(vaultProposalSchema, raw),
    );
    return {
      id: proposal.id,
      status: proposal.status,
      message: 'No se ha escrito nada: consulta list_vault_proposals para ver la decisión.',
    };
  },
};

const listTool: ToolDefinition = {
  name: 'list_vault_proposals',
  description: 'Tus propuestas de cambios en los vaults y su estado.',
  inputSchema: object({}),
  schema: z.object({}),
  gatedAs: null,
  scope: [...NOTE_READ_SCOPES, ...NOTE_WRITE_SCOPES],
  compact: true,
  run: async (ctx: ToolContext) => ({
    proposals: (await listProposals(agentViewer(ctx.actor))).map(
      ({ id, action, vault, path, status, message, createdAt }) => ({
        id,
        action,
        vault,
        path,
        status,
        message,
        createdAt,
      }),
    ),
  }),
};

export const VAULT_TOOLS: ToolDefinition[] = [searchTool, getTool, proposeTool, listTool];
