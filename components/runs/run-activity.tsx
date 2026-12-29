import { Ban, Check, CirclePlus, Clock, FileText, Play, ShieldCheck, X } from 'lucide-react';
import Link from 'next/link';

import { AgentPanel } from '@/components/agents/agent-panel';
import { Timeline, type TimelineItem } from '@/components/notes/timeline';
import { APPROVAL_STATUS_META, RUN_STATUS_META } from '@/lib/constants';
import type { ApprovalDTO, ArtifactDTO, RunDTO } from '@/lib/types';

/**
 * The dated facts the server keeps about a run: its own clock, what it left and
 * what it asked permission for. There is no log of status changes, so none is
 * drawn.
 */
export function RunActivity({
  run,
  artifacts,
  approvals,
}: {
  run: RunDTO;
  artifacts: ArtifactDTO[];
  approvals: ApprovalDTO[];
}) {
  const items: TimelineItem[] = [
    { id: 'created', at: run.createdAt, icon: CirclePlus, title: 'Run creado', who: run.agent?.name },
  ];

  if (run.startedAt) {
    items.push({ id: 'started', at: run.startedAt, icon: Play, title: 'Empezó a ejecutarse' });
  }

  for (const artifact of artifacts) {
    items.push({
      id: artifact.id,
      at: artifact.createdAt,
      icon: FileText,
      title: `Artefacto: ${artifact.name}`,
    });
  }

  for (const approval of approvals) {
    const link = (
      <Link href={`/approvals?id=${approval.id}`} className="text-[11px] underline underline-offset-2">
        Abrir aprobación
      </Link>
    );
    items.push({
      id: `${approval.id}-asked`,
      at: approval.createdAt,
      icon: ShieldCheck,
      tone: approval.status === 'pending' ? 'warning' : undefined,
      title: `Pidió aprobación: ${approval.title}`,
      body: link,
    });
    if (approval.status !== 'pending') {
      const approved = approval.status === 'approved';
      items.push({
        id: `${approval.id}-closed`,
        at: approval.decidedAt ?? approval.expiresAt,
        icon: approved ? Check : approval.status === 'expired' ? Clock : X,
        tone: approved ? 'success' : 'danger',
        title: `Aprobación ${APPROVAL_STATUS_META[approval.status].label.toLowerCase()}: ${approval.title}`,
        who: approval.decidedByUserName ?? undefined,
      });
    }
  }

  if (run.finishedAt) {
    items.push({
      id: 'finished',
      at: run.finishedAt,
      icon: run.status === 'succeeded' ? Check : run.status === 'cancelled' ? Ban : X,
      tone: run.status === 'succeeded' ? 'success' : run.status === 'failed' ? 'danger' : undefined,
      title: `Terminó: ${RUN_STATUS_META[run.status].label.toLowerCase()}`,
    });
  }

  return (
    <AgentPanel title="Actividad">
      <div className="p-3">
        <Timeline items={items} />
      </div>
    </AgentPanel>
  );
}
