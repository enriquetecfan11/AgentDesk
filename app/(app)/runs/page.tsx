import { z } from 'zod';

import { RunsWorkspace } from '@/components/runs/runs-workspace';
import { RUN_STATUSES } from '@/lib/constants';
import { listAgents } from '@/lib/domain/agents';
import { listRuns } from '@/lib/domain/runs';

export const dynamic = 'force-dynamic';

const uuid = (value?: string) => (value && z.uuid().safeParse(value).success ? value : undefined);

/**
 * Runs.
 *
 * El listado llega filtrado del servidor cuando la URL trae `?agentId=` o
 * `?taskId=`, de modo que las fichas de agente y tarea enlazan a algo acotado.
 */
export default async function RunsPage({
  searchParams,
}: {
  searchParams: Promise<{ agentId?: string; taskId?: string; estado?: string }>;
}) {
  const params = await searchParams;
  const agentId = uuid(params.agentId);
  const taskId = uuid(params.taskId);

  const [runs, agents] = await Promise.all([
    listRuns({ agentId, taskId, limit: 200 }),
    listAgents({ includeArchived: true }),
  ]);

  return (
    <RunsWorkspace
      runs={runs}
      agents={agents.map((agent) => ({ id: agent.id, name: agent.name }))}
      agentId={agentId}
      taskId={taskId}
      initialStatus={RUN_STATUSES.find((value) => value === params.estado)}
    />
  );
}
