import Link from 'next/link';
import { z } from 'zod';

import { ApprovalsWorkspace } from '@/components/approvals/approvals-workspace';
import { APPROVAL_STATUSES } from '@/lib/constants';
import { listAgents } from '@/lib/domain/agents';
import { getApproval, listApprovals } from '@/lib/domain/approvals';
import { releaseExpiredLeases } from '@/lib/domain/claims';
import { countPendingProposals } from '@/lib/domain/vault';

export const dynamic = 'force-dynamic';

const uuid = (value?: string) => (value && z.uuid().safeParse(value).success ? value : undefined);

/**
 * The approvals inbox.
 *
 * Both sweeps run on load — overdue approvals become `expired`, tasks whose
 * holder went quiet go back to the queue — so what you see is the state as of
 * this render rather than as of the last time something happened to write it.
 *
 * `?agentId=`, `?taskId=`, `?estado=` and `?id=` are how other screens link here.
 */
export default async function ApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<{ agentId?: string; taskId?: string; estado?: string; id?: string }>;
}) {
  const params = await searchParams;
  const agentId = uuid(params.agentId);
  const taskId = uuid(params.taskId);
  const id = uuid(params.id);

  const [listed, agents, proposals] = await Promise.all([
    listApprovals({ agentId, taskId, limit: 200 }),
    listAgents({ includeArchived: true }),
    countPendingProposals(),
    releaseExpiredLeases(),
  ]);

  // A link to an older approval must still open it.
  const linked = id && !listed.some((item) => item.id === id) ? await getApproval(id) : null;

  return (
    <div className="flex h-full flex-col">
      {proposals > 0 && (
        <p className="shrink-0 border-b border-border px-4 py-2 text-xs">
          Hay {proposals === 1 ? 'una propuesta' : `${proposals} propuestas`} de agentes sobre los
          vaults.{' '}
          <Link href="/notes/vault?view=proposals" className="underline">
            Revisar
          </Link>
        </p>
      )}
      <ApprovalsWorkspace
        approvals={linked ? [...listed, linked] : listed}
        agents={agents.map((agent) => ({ id: agent.id, name: agent.name }))}
        agentId={agentId}
        taskId={taskId}
        initialStatus={
          // A direct link to one approval must not hide it behind the default filter.
          params.estado === 'all' || APPROVAL_STATUSES.some((value) => value === params.estado)
            ? params.estado
            : id
              ? 'all'
              : undefined
        }
        initialId={id}
      />
    </div>
  );
}
