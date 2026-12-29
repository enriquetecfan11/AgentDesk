import { notFound } from 'next/navigation';
import { z } from 'zod';

import { AgentDetail } from '@/components/agents/agent-detail';
import { AGENT_TABS } from '@/lib/agent-tabs';
import { getBaseUrl } from '@/lib/base-url';
import { listAgentGroups } from '@/lib/domain/agent-groups';
import { getAgent, listTokens } from '@/lib/domain/agents';
import { listDelegations } from '@/lib/domain/delegations';
import { listRuns } from '@/lib/domain/runs';
import { listTasks } from '@/lib/domain/tasks';

export const dynamic = 'force-dynamic';

/** Ficha de un agente, por pestañas; `?tab=` abre una en concreto. */
export default async function AgentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const { tab } = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();

  const agent = await getAgent(id);
  if (!agent) notFound();

  const [tokens, delegations, runs, tasks, groups] = await Promise.all([
    listTokens(id),
    listDelegations({ agentId: id, limit: 50 }),
    listRuns({ agentId: id, limit: 25 }),
    listTasks({ limit: 200 }),
    listAgentGroups(),
  ]);

  // The origin the user actually opened: the quick-start commands and the MCP
  // endpoint must be reachable from that same device.
  const baseUrl = await getBaseUrl();

  return (
    <AgentDetail
      agent={agent}
      groups={groups}
      tokens={tokens}
      delegations={delegations}
      runs={runs}
      // Only the fields the "delegate" dialog needs; the DTO is heavy.
      tasks={tasks.map((task) => ({ id: task.id, title: task.title, status: task.status }))}
      baseUrl={baseUrl}
      initialTab={AGENT_TABS.find((candidate) => candidate === tab) ?? 'resumen'}
    />
  );
}
