import { isLiveToken } from '@/components/agents/agent-state';
import { AgentsWorkspace } from '@/components/agents/agents-workspace';
import { listAgentGroups } from '@/lib/domain/agent-groups';
import { listAgents, listTokens } from '@/lib/domain/agents';
import { listTasks } from '@/lib/domain/tasks';

export const dynamic = 'force-dynamic';

/** Agentes: identidades con token propio, cola de trabajo y runs. */
export default async function AgentsPage() {
  const [agents, groups, tasks] = await Promise.all([
    listAgents({ includeArchived: true }),
    listAgentGroups(),
    listTasks({ limit: 200 }),
  ]);

  // The agent counters only leave revoked tokens out; expired ones do not work either.
  const liveTokens = Object.fromEntries(
    await Promise.all(
      agents
        .filter((agent) => agent.tokenCount > 0)
        .map(async (agent) => {
          const tokens = await listTokens(agent.id);
          return [agent.id, tokens.filter(isLiveToken).length] as const;
        }),
    ),
  );

  return (
    <AgentsWorkspace
      initialAgents={agents}
      groups={groups}
      liveTokens={liveTokens}
      tasks={tasks.map((task) => ({ id: task.id, title: task.title, status: task.status }))}
    />
  );
}
