'use client';

import { ShieldCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { ApprovalDetail } from '@/components/approvals/approval-detail';
import { formatCountdown } from '@/components/approvals/countdown';
import { ScopeChip } from '@/components/shared/scope-chip';
import { Segmented } from '@/components/shared/segmented';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { APPROVAL_STATUSES, APPROVAL_STATUS_META, RISK_META } from '@/lib/constants';
import { formatRelative } from '@/lib/dates';
import type { AgentRef, ApprovalDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

const ALL = 'all';

/**
 * The inbox of parked actions: list on the left, decision on the right; one at
 * a time on a narrow screen.
 *
 * Defaults to the pending ones: this is a to-do list. Nothing is selected on
 * its own, so a decision always starts with the person choosing what to read.
 * The filters and the selection live in the URL; agent and task are applied by
 * the server.
 */
export function ApprovalsWorkspace({
  approvals,
  agents,
  agentId,
  taskId,
  initialStatus,
  initialId,
}: {
  approvals: ApprovalDTO[];
  agents: AgentRef[];
  agentId?: string;
  taskId?: string;
  initialStatus?: string;
  initialId?: string;
}) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus ?? 'pending');
  const [selectedId, setSelectedId] = useState(initialId ?? null);

  useEffect(() => setStatus(initialStatus ?? 'pending'), [initialStatus]);
  useEffect(() => setSelectedId(initialId ?? null), [initialId]);

  const filtered = status === ALL ? approvals : approvals.filter((item) => item.status === status);
  // Looked up in the whole list: a decided item stays open after leaving the filter.
  const selected = approvals.find((item) => item.id === selectedId) ?? null;
  const pendingCount = approvals.filter((item) => item.status === 'pending').length;

  function url(next: { status?: string; agentId?: string; taskId?: string; id?: string | null }) {
    const view = { status, agentId, taskId, id: selectedId, ...next };
    const params = new URLSearchParams();
    if (view.status !== 'pending') params.set('estado', view.status);
    if (view.agentId) params.set('agentId', view.agentId);
    if (view.taskId) params.set('taskId', view.taskId);
    if (view.id) params.set('id', view.id);
    const query = params.toString();
    return query ? `/approvals?${query}` : '/approvals';
  }

  function select(id: string | null) {
    setSelectedId(id);
    window.history.replaceState(null, '', url({ id }));
  }

  function filterStatus(next: string) {
    setStatus(next);
    window.history.replaceState(null, '', url({ status: next }));
  }

  const scopedTask = taskId
    ? (approvals.find((item) => item.task?.id === taskId)?.task?.title ?? taskId.slice(0, 8))
    : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header
        className={cn(
          'shrink-0 space-y-2 border-b border-border px-3 py-2.5 md:px-4',
          selected && 'hidden lg:block',
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0">
            <h1 className="text-base font-semibold tracking-tight">Aprobaciones</h1>
            <p className="text-[11px] text-muted-foreground">
              {pendingCount === 0
                ? 'Nada esperando tu decisión'
                : `${pendingCount} esperando tu decisión`}
              {approvals.length >= 200 && ' · se muestran 200'}
            </p>
          </div>
          {scopedTask && (
            <ScopeChip
              label={`Tarea: ${scopedTask}`}
              onClear={() => router.replace(url({ taskId: undefined, id: null }))}
            />
          )}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="min-w-0 overflow-x-auto">
            <Segmented
              label="Filtrar por estado"
              value={status}
              onChange={filterStatus}
              options={[
                ...APPROVAL_STATUSES.map((value) => ({
                  value,
                  label: APPROVAL_STATUS_META[value].label,
                  count: approvals.filter((item) => item.status === value).length,
                })),
                { value: ALL, label: 'Todas', count: approvals.length },
              ]}
            />
          </div>
          <Select
            value={agentId ?? ALL}
            onValueChange={(value) =>
              router.replace(url({ agentId: value === ALL ? undefined : value, id: null }))
            }
          >
            <SelectTrigger className="h-8 w-full text-xs sm:ml-auto sm:w-48" aria-label="Filtrar por agente">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL} className="text-xs">
                Todos los agentes
              </SelectItem>
              {agents.map((agent) => (
                <SelectItem key={agent.id} value={agent.id} className="text-xs">
                  {agent.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <div
          className={cn(
            'min-h-0 w-full overflow-y-auto lg:w-[22rem] lg:shrink-0 lg:border-r lg:border-border',
            selected && 'hidden lg:block',
          )}
        >
          {filtered.length === 0 ? (
            <div className="space-y-2 px-6 py-14 text-center">
              <ShieldCheck className="mx-auto size-5 text-muted-foreground" />
              <h2 className="text-sm font-medium">
                {approvals.length === 0 && !agentId && !taskId
                  ? 'Todavía no te han pedido nada'
                  : 'Ninguna coincide'}
              </h2>
              <p className="text-xs text-muted-foreground">
                Cuando un agente quiera delegar, ejecutar o enviar algo, aparecerá aquí y no pasará
                nada hasta que tú decidas.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border border-b border-border">
              {filtered.map((approval) => {
                const risk = RISK_META[approval.risk];
                const meta = APPROVAL_STATUS_META[approval.status];

                return (
                  <li key={approval.id}>
                    <button
                      type="button"
                      aria-current={approval.id === selectedId ? 'true' : undefined}
                      onClick={() => select(approval.id)}
                      className={cn(
                        'block w-full px-3 py-2 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                        approval.id === selectedId && 'bg-muted',
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <span className={cn('size-2 shrink-0 rounded-full', risk.dot)} aria-hidden />
                        <span className="sr-only">Riesgo {risk.label}.</span>
                        <span className="min-w-0 flex-1 truncate text-sm">{approval.title}</span>
                      </span>
                      <span className="mt-0.5 flex items-center gap-2 pl-4 text-[11px] text-muted-foreground">
                        <span className={cn('shrink-0', meta.text)}>{meta.label}</span>
                        <span className="min-w-0 flex-1 truncate">
                          {approval.agent?.name ?? '—'} · {approval.tool}
                        </span>
                        <span className="shrink-0">
                          {approval.status === 'pending'
                            ? formatCountdown(approval.secondsLeft)
                            : formatRelative(approval.decidedAt ?? approval.createdAt)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className={cn('min-h-0 min-w-0 flex-1 flex-col', selected ? 'flex' : 'hidden lg:flex')}>
          {selected ? (
            <ApprovalDetail
              key={selected.id}
              approval={selected}
              onBack={() => select(null)}
              onDecided={() => router.refresh()}
            />
          ) : (
            <p className="m-auto px-6 text-center text-xs text-muted-foreground">
              Elige una aprobación para leerla y decidir.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
