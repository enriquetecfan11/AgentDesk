import { notFound } from 'next/navigation';
import { z } from 'zod';

import { RunDetailLive } from '@/components/runs/run-detail';
import { listApprovals } from '@/lib/domain/approvals';
import { listDelegations } from '@/lib/domain/delegations';
import { getRunDetail } from '@/lib/domain/runs';
import { RUN_TABS } from '@/lib/run-tabs';

export const dynamic = 'force-dynamic';

/** Detalle de un run, por pestañas; `?tab=` abre una en concreto. */
export default async function RunPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const { tab } = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();

  const detail = await getRunDetail(id);
  if (!detail) notFound();

  const { agentId, delegationId } = detail.run;
  const [approvals, delegations] = await Promise.all([
    listApprovals({ agentId, limit: 200 }),
    delegationId ? listDelegations({ agentId, limit: 200 }) : [],
  ]);

  return (
    <RunDetailLive
      key={id}
      initial={detail}
      approvals={approvals.filter((approval) => approval.runId === id)}
      delegation={delegations.find((item) => item.id === delegationId) ?? null}
      initialTab={RUN_TABS.find((candidate) => candidate === tab) ?? 'resumen'}
    />
  );
}
