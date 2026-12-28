import 'server-only';

import { and, asc, eq, ne, sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { agentGroups, type AgentGroup } from '@/lib/db/schema';
import { conflict, invalid } from '@/lib/domain/errors';
import type { AgentGroupDTO } from '@/lib/types';
import type { AgentGroupCreateInput, AgentGroupUpdateInput } from '@/lib/validation';

function serialize(group: AgentGroup): AgentGroupDTO {
  return { id: group.id, name: group.name, sortOrder: group.sortOrder };
}

export async function listAgentGroups(): Promise<AgentGroupDTO[]> {
  const rows = await db
    .select()
    .from(agentGroups)
    .orderBy(asc(agentGroups.sortOrder), asc(agentGroups.name));
  return rows.map(serialize);
}

export async function requireAgentGroup(id: string): Promise<void> {
  const [row] = await db
    .select({ id: agentGroups.id })
    .from(agentGroups)
    .where(eq(agentGroups.id, id))
    .limit(1);
  if (!row) throw invalid('El grupo no existe');
}

/** Names are compared without case: "Muse" and "muse" would read as one folder. */
async function assertNameFree(name: string, exceptId?: string): Promise<void> {
  const sameName = sql`lower(${agentGroups.name}) = lower(${name})`;
  const [row] = await db
    .select({ id: agentGroups.id })
    .from(agentGroups)
    .where(exceptId ? and(sameName, ne(agentGroups.id, exceptId)) : sameName)
    .limit(1);
  if (row) throw conflict('Ya hay un grupo con ese nombre');
}

export async function createAgentGroup(input: AgentGroupCreateInput): Promise<AgentGroupDTO> {
  await assertNameFree(input.name);

  const [{ next }] = await db
    .select({ next: sql<number>`coalesce(max(${agentGroups.sortOrder}) + 1, 0)`.mapWith(Number) })
    .from(agentGroups);

  const [row] = await db
    .insert(agentGroups)
    .values({ name: input.name, sortOrder: next })
    .returning();
  return serialize(row);
}

export async function updateAgentGroup(
  id: string,
  input: AgentGroupUpdateInput,
): Promise<AgentGroupDTO | null> {
  if (input.name !== undefined) await assertNameFree(input.name, id);

  const [row] = await db
    .update(agentGroups)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(agentGroups.id, id))
    .returning();
  return row ? serialize(row) : null;
}

/** Its agents are kept: the foreign key leaves them without a group. */
export async function deleteAgentGroup(id: string): Promise<AgentGroupDTO | null> {
  const [row] = await db.delete(agentGroups).where(eq(agentGroups.id, id)).returning();
  return row ? serialize(row) : null;
}
