import Link from 'next/link';

import { ApprovalsWorkspace } from '@/components/approvals/approvals-workspace';
import { listApprovals } from '@/lib/domain/approvals';
import { releaseExpiredLeases } from '@/lib/domain/claims';
import { countPendingProposals } from '@/lib/domain/vault';

export const dynamic = 'force-dynamic';

/**
 * The approvals inbox.
 *
 * Both sweeps run on load — overdue approvals become `expired`, tasks whose
 * holder went quiet go back to the queue — so what you see is the state as of
 * this render rather than as of the last time something happened to write it.
 */
export default async function ApprovalsPage() {
  const [approvals, proposals] = await Promise.all([
    listApprovals({ limit: 200 }),
    countPendingProposals(),
    releaseExpiredLeases(),
  ]);

  return (
    <>
      {proposals > 0 && (
        <p className="mx-auto mt-4 max-w-5xl rounded-md border border-border px-4 py-2 text-sm">
          Hay {proposals === 1 ? 'una propuesta' : `${proposals} propuestas`} de agentes sobre los
          vaults.{' '}
          <Link href="/notes/vault?view=proposals" className="underline">
            Revisar
          </Link>
        </p>
      )}
      <ApprovalsWorkspace initialApprovals={approvals} />
    </>
  );
}
