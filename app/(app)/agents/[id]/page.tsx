import { notFound } from 'next/navigation';
import { z } from 'zod';

import { AgentDetail } from '@/components/agents/agent-detail';
import { agentEndpoints } from '@/lib/agent-endpoints';
import { AGENT_TABS } from '@/lib/agent-tabs';
import { getBaseUrl } from '@/lib/base-url';
import { listAgentGroups } from '@/lib/domain/agent-groups';
import { getAgent, listTokens } from '@/lib/domain/agents';
import { listDelegations } from '@/lib/domain/delegations';
import { listMcpRequests } from '@/lib/domain/mcp-requests';
import { listRuns } from '@/lib/domain/runs';
import { listTasks } from '@/lib/domain/tasks';
import { getEnv } from '@/lib/env';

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

  const [tokens, delegations, runs, tasks, groups, requests] = await Promise.all([
    listTokens(id),
    listDelegations({ agentId: id, limit: 50 }),
    listRuns({ agentId: id, limit: 25 }),
    listTasks({ limit: 200 }),
    listAgentGroups(),
    listMcpRequests(id),
  ]);

  // The agent runs on another machine, so both ways in are offered; the origin
  // the person opened only decides which one starts selected.
  const baseUrl = await getBaseUrl();
  const env = getEnv();
  const endpoints = agentEndpoints({
    lan: env.APP_LAN_URL,
    tailscale: env.APP_TAILSCALE_URL,
    known: [env.APP_BASE_URL, ...env.APP_EXTRA_ORIGINS],
    current: baseUrl,
  });

  return (
    <AgentDetail
      agent={agent}
      groups={groups}
      tokens={tokens}
      delegations={delegations}
      runs={runs}
      requests={requests}
      // Only the fields the "delegate" dialog needs; the DTO is heavy.
      tasks={tasks.map((task) => ({ id: task.id, title: task.title, status: task.status }))}
      baseUrl={baseUrl}
      endpoints={endpoints}
      initialTab={AGENT_TABS.find((candidate) => candidate === tab) ?? 'resumen'}
    />
  );
}
