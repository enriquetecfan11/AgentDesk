import 'server-only';

import { desc, eq } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { apiTokens, mcpRequests } from '@/lib/db/schema';
import { clipText } from '@/lib/mcp/request-args';
import type { McpRequestDTO, McpRequestStatus } from '@/lib/types';

export type RecordMcpRequestInput = {
  agentId: string;
  tokenId: string;
  tool: string;
  status: McpRequestStatus;
  args: Record<string, unknown>;
  error: string | null;
  durationMs: number;
};

/** Like the activity log: recording must never break the call it describes. */
export async function recordMcpRequest(input: RecordMcpRequestInput): Promise<void> {
  try {
    await db.insert(mcpRequests).values({
      ...input,
      tool: clipText(input.tool),
      error: input.error === null ? null : clipText(input.error, 500),
    });
  } catch (error) {
    console.error('[mcp] no se pudo registrar la petición', error);
  }
}

export async function listMcpRequests(agentId: string, limit = 50): Promise<McpRequestDTO[]> {
  const rows = await db
    .select({ request: mcpRequests, tokenName: apiTokens.name })
    .from(mcpRequests)
    .leftJoin(apiTokens, eq(apiTokens.id, mcpRequests.tokenId))
    .where(eq(mcpRequests.agentId, agentId))
    .orderBy(desc(mcpRequests.createdAt))
    .limit(limit);

  return rows.map(({ request, tokenName }) => ({
    id: request.id,
    tool: request.tool,
    status: request.status as McpRequestStatus,
    args: request.args as Record<string, unknown>,
    error: request.error,
    durationMs: request.durationMs,
    tokenName,
    createdAt: request.createdAt.toISOString(),
  }));
}
