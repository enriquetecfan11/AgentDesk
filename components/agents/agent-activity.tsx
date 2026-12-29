'use client';

import { Check, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import { AgentPanel, PanelEmpty } from '@/components/agents/agent-panel';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import { DELEGATION_STATUS_META, RUN_STATUS_META } from '@/lib/constants';
import { formatRelative, formatTimestamp } from '@/lib/dates';
import type { AgentDTO, DelegationDTO, RunDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

export const isOpenDelegation = (delegation: DelegationDTO) =>
  ['pending', 'accepted', 'in_progress'].includes(delegation.status);

/** The work handed to the agent and what it has run. */
export function AgentActivity({
  agent,
  delegations,
  runs,
}: {
  agent: AgentDTO;
  delegations: DelegationDTO[];
  runs: RunDTO[];
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const open = delegations.filter(isOpenDelegation).length;

  async function review(delegation: DelegationDTO, action: 'approve' | 'cancel') {
    setBusyId(delegation.id);
    try {
      await api.patch(`/api/delegations/${delegation.id}`, { action });
      toast.success(action === 'approve' ? 'Delegación aprobada' : 'Delegación cancelada');
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo actualizar');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-3">
      <AgentPanel
        title="Delegaciones"
        description={open > 0 ? `${open} abiertas de ${delegations.length}` : 'Ninguna abierta'}
      >
        {delegations.length === 0 ? (
          <PanelEmpty>Todavía no se le ha delegado nada.</PanelEmpty>
        ) : (
          <ul className="divide-y divide-border">
            {delegations.map((delegation) => {
              const meta = DELEGATION_STATUS_META[delegation.status];
              const needsApproval =
                delegation.requiresApproval &&
                delegation.approvedAt === null &&
                delegation.status === 'pending';

              return (
                <li key={delegation.id} className="flex flex-wrap items-start gap-2 px-3 py-2">
                  <span className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', meta.dot)} aria-hidden />

                  <div className="min-w-0 flex-1">
                    <p className="text-sm">{delegation.title}</p>
                    {delegation.instructions && (
                      <p className="line-clamp-2 text-xs text-muted-foreground">
                        {delegation.instructions}
                      </p>
                    )}
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-2xs text-muted-foreground">
                      <span className={meta.text}>{meta.label}</span>
                      {delegation.task && (
                        <Link
                          href={`/tasks?tarea=${delegation.task.id}`}
                          className="truncate hover:text-foreground hover:underline"
                        >
                          tarea: {delegation.task.title}
                        </Link>
                      )}
                      <span>{formatRelative(delegation.createdAt)}</span>
                    </p>
                  </div>

                  {needsApproval && (
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-control-sm gap-1 px-2 text-2xs"
                        disabled={busyId === delegation.id}
                        onClick={() => void review(delegation, 'approve')}
                      >
                        <Check className="size-3.5" />
                        Aprobar
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-control-sm gap-1 px-2 text-2xs text-muted-foreground"
                        disabled={busyId === delegation.id}
                        onClick={() => void review(delegation, 'cancel')}
                      >
                        <X className="size-3.5" />
                        Rechazar
                      </Button>
                    </div>
                  )}

                  {!needsApproval && isOpenDelegation(delegation) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-control-sm px-2 text-2xs text-muted-foreground"
                      disabled={busyId === delegation.id}
                      onClick={() => void review(delegation, 'cancel')}
                    >
                      Cancelar
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </AgentPanel>

      <AgentPanel
        title="Aprobaciones"
        description="Lo que ha pedido permiso para hacer"
        action={
          <Link
            href={`/approvals?agentId=${agent.id}&estado=all`}
            className="text-2xs text-muted-foreground hover:text-foreground"
          >
            Ver todas
          </Link>
        }
      >
        <p className="px-3 py-2 text-xs">
          <Link href={`/approvals?agentId=${agent.id}`} className="underline underline-offset-2">
            Ver las que esperan tu decisión
          </Link>
        </p>
      </AgentPanel>

      <AgentPanel
        title="Runs"
        description={`${agent.activeRuns} en curso`}
        action={
          <Link
            href={`/runs?agentId=${agent.id}`}
            className="text-2xs text-muted-foreground hover:text-foreground"
          >
            Ver todos
          </Link>
        }
      >
        <RunList runs={runs.slice(0, 8)} />
      </AgentPanel>
    </div>
  );
}

export function RunList({ runs }: { runs: RunDTO[] }) {
  if (runs.length === 0) return <PanelEmpty>Sin ejecuciones registradas.</PanelEmpty>;

  return (
    <ul className="divide-y divide-border">
      {runs.map((run) => {
        const meta = RUN_STATUS_META[run.status];

        return (
          <li key={run.id}>
            <Link
              href={`/runs/${run.id}`}
              className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-2 hover:bg-muted/50"
            >
              <span className={cn('size-1.5 shrink-0 rounded-full', meta.dot)} aria-hidden />
              <span className={cn('text-xs', meta.text)}>{meta.label}</span>
              <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                {run.task?.title ?? run.id.slice(0, 8)}
              </span>
              <span className="shrink-0 text-2xs text-muted-foreground">
                {run.durationMs !== null ? `${(run.durationMs / 1000).toFixed(1)} s` : ''}
                {run.logCount > 0 && ` · ${run.logCount} logs`}
              </span>
              <span className="shrink-0 text-2xs text-muted-foreground">
                {formatTimestamp(run.createdAt)}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
