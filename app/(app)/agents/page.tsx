import { AgentsWorkspace } from '@/components/agents/agents-workspace';
import { listAgentGroups } from '@/lib/domain/agent-groups';
import { listAgents } from '@/lib/domain/agents';

export const dynamic = 'force-dynamic';

/** Agentes: identidades con token propio, cola de trabajo y runs. */
export default async function AgentsPage() {
  const [agents, groups] = await Promise.all([
    listAgents({ includeArchived: true }),
    listAgentGroups(),
  ]);

  return <AgentsWorkspace initialAgents={agents} groups={groups} />;
}
