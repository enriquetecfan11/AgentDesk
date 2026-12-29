'use client';

import { ArrowLeft, Check, Copy, Radio } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { toast } from 'sonner';

import { AgentPanel } from '@/components/agents/agent-panel';
import { formatDuration } from '@/components/runs/format';
import { RunActivity } from '@/components/runs/run-activity';
import { RunArtifacts } from '@/components/runs/run-artifacts';
import { RunLogs } from '@/components/runs/run-logs';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import { copyText } from '@/lib/clipboard';
import { APPROVAL_STATUS_META, DELEGATION_STATUS_META, RUN_STATUS_META } from '@/lib/constants';
import { formatTimestamp } from '@/lib/dates';
import { RUN_TABS, type RunTab } from '@/lib/run-tabs';
import type { ApprovalDTO, DelegationDTO, RunDetailDTO, RunLogDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

const TAB_LABELS: Record<RunTab, string> = {
  resumen: 'Resumen',
  logs: 'Logs',
  artefactos: 'Artefactos',
  actividad: 'Actividad',
};

/**
 * Un run, en vivo.
 *
 * El estado inicial llega del servidor y el resto por SSE: las líneas se
 * añaden según llegan y los cambios de estado recargan el run entero (son
 * pocos y traen los tiempos ya calculados en el servidor).
 */
export function RunDetailLive({
  initial,
  approvals,
  delegation,
  initialTab,
}: {
  initial: RunDetailDTO;
  /** Approvals the agent asked for during this run. */
  approvals: ApprovalDTO[];
  delegation: DelegationDTO | null;
  initialTab: RunTab;
}) {
  const runId = initial.run.id;

  const [detail, setDetail] = useState(initial);
  const [logs, setLogs] = useState<RunLogDTO[]>(initial.logs);
  const [tab, setTab] = useState<RunTab>(initialTab);
  const [copied, setCopied] = useState(false);

  const seen = useRef(new Set(initial.logs.map((log) => log.id)));

  const reload = useCallback(async () => {
    try {
      const next = await api.get<RunDetailDTO>(`/api/runs/${runId}`);
      setDetail(next);
      setLogs(next.logs);
      seen.current = new Set(next.logs.map((log) => log.id));
    } catch {
      // Si falla, el siguiente evento vuelve a intentarlo.
    }
  }, [runId]);

  useEffect(() => {
    const source = new EventSource('/api/events');

    const onLog = (event: MessageEvent) => {
      const log = JSON.parse(event.data) as RunLogDTO;
      if (log.runId !== runId || seen.current.has(log.id)) return;

      seen.current.add(log.id);
      setLogs((previous) => [...previous, log]);
    };

    const onRunEvent = (event: MessageEvent) => {
      const data = JSON.parse(event.data) as { id?: string; runId?: string } | null;
      // Los eventos de artefacto llevan el run en `runId`; `id` es el artefacto.
      if (data?.id === runId || data?.runId === runId) void reload();
    };

    source.addEventListener('run.log', onLog);
    source.addEventListener('run.updated', onRunEvent);
    source.addEventListener('run.artifact', onRunEvent);
    source.onerror = () => undefined;

    return () => {
      source.removeEventListener('run.log', onLog);
      source.removeEventListener('run.updated', onRunEvent);
      source.removeEventListener('run.artifact', onRunEvent);
      source.close();
    };
  }, [runId, reload]);

  const run = detail.run;
  const meta = RUN_STATUS_META[run.status];
  const live = run.status === 'running' || run.status === 'queued';
  const total = Math.max(run.logCount, logs.length);
  const counts: Partial<Record<RunTab, number>> = {
    logs: total,
    artefactos: detail.artifacts.length,
  };

  function show(next: RunTab) {
    setTab(next);
    window.history.replaceState(null, '', `/runs/${runId}?tab=${next}`);
  }

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = RUN_TABS[(RUN_TABS.indexOf(tab) + step + RUN_TABS.length) % RUN_TABS.length];
    show(next);
    event.currentTarget.querySelector<HTMLButtonElement>(`#run-tab-${next}`)?.focus();
  }

  // Panels stay mounted so that switching tabs keeps the log filters.
  const panel = (id: RunTab, content: ReactNode) => (
    <div
      role="tabpanel"
      id={`run-panel-${id}`}
      aria-labelledby={`run-tab-${id}`}
      hidden={tab !== id}
      className="space-y-3"
    >
      {content}
    </div>
  );

  return (
    <div className="mx-auto max-w-4xl space-y-3 px-3 py-4 md:px-5">
      <Link
        href="/runs"
        className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        Runs
      </Link>

      <header className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-base font-semibold tracking-tight">
            {run.task?.title ?? 'Run sin tarea'}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            <span className={cn('inline-flex items-center gap-1.5', meta.text)}>
              <span className={cn('size-2 rounded-full', meta.dot, live && 'animate-pulse')} aria-hidden />
              {meta.label}
            </span>
            {run.agent && (
              <Link href={`/agents/${run.agent.id}`} className="hover:text-foreground hover:underline">
                {run.agent.name}
              </Link>
            )}
            <span className="tabular-nums">Duración: {formatDuration(run.durationMs)}</span>
            {live && (
              <span className="inline-flex items-center gap-1">
                <Radio className="size-3" />
                en vivo
              </span>
            )}
            <code className="font-mono">{run.id.slice(0, 8)}</code>
          </p>
        </div>

        <Button
          size="sm"
          variant="ghost"
          className="h-7 gap-1.5 px-2 text-[11px] text-muted-foreground"
          onClick={async () => {
            const ok = await copyText(run.id);
            setCopied(ok);
            toast[ok ? 'success' : 'error'](ok ? 'Id copiado' : 'No se pudo copiar');
          }}
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          Copiar id
        </Button>
      </header>

      <div
        role="tablist"
        aria-label="Secciones del run"
        onKeyDown={move}
        className="flex gap-0.5 overflow-x-auto border-b border-border pb-1"
      >
        {RUN_TABS.map((id) => (
          <button
            key={id}
            id={`run-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls={`run-panel-${id}`}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => show(id)}
            className={cn(
              'h-9 shrink-0 rounded-md px-3 text-xs text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground sm:h-8',
              tab === id && 'bg-muted font-medium text-foreground',
            )}
          >
            {TAB_LABELS[id]}
            {counts[id] !== undefined && (
              <span className="ml-1 tabular-nums opacity-70">{counts[id]}</span>
            )}
          </button>
        ))}
      </div>

      {panel(
        'resumen',
        <>
          {run.error && (
            <AgentPanel title="Error">
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words px-3 py-2 font-mono text-[11px] text-red-600 dark:text-red-400">
                {run.error}
              </pre>
            </AgentPanel>
          )}

          <dl className="grid grid-cols-2 gap-3 rounded-md border border-border bg-card px-3 py-2.5 text-xs sm:grid-cols-4">
            <Fact label="Agente">
              {run.agent ? (
                <Link href={`/agents/${run.agent.id}`} className="hover:underline">
                  {run.agent.name}
                </Link>
              ) : (
                '—'
              )}
            </Fact>
            <Fact label="Tarea">
              {run.task ? (
                <Link href={`/tasks?tarea=${run.task.id}`} className="hover:underline">
                  {run.task.title}
                </Link>
              ) : (
                '—'
              )}
            </Fact>
            <Fact label="Creado">{formatTimestamp(run.createdAt)}</Fact>
            <Fact label="Inicio">{run.startedAt ? formatTimestamp(run.startedAt) : '—'}</Fact>
            <Fact label="Fin">{run.finishedAt ? formatTimestamp(run.finishedAt) : '—'}</Fact>
            <Fact label="Duración">{formatDuration(run.durationMs)}</Fact>
            <Fact label="Coste">{run.costUsd !== null ? `$${run.costUsd.toFixed(4)}` : '—'}</Fact>
            <Fact label="Artefactos">{detail.artifacts.length}</Fact>
          </dl>

          {(run.delegationId || run.task || approvals.length > 0) && (
            <AgentPanel title="Relacionado">
              <ul className="divide-y divide-border text-xs">
                {run.delegationId && (
                  <li className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <span className="text-muted-foreground">Delegación</span>
                    <Link
                      href={`/agents/${run.agentId}?tab=actividad`}
                      className="min-w-0 flex-1 truncate hover:underline"
                    >
                      {delegation?.title ?? run.delegationId.slice(0, 8)}
                    </Link>
                    {delegation && (
                      <span className={DELEGATION_STATUS_META[delegation.status].text}>
                        {DELEGATION_STATUS_META[delegation.status].label}
                      </span>
                    )}
                  </li>
                )}
                {approvals.map((approval) => (
                  <li key={approval.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <span className="text-muted-foreground">Aprobación</span>
                    <Link
                      href={`/approvals?id=${approval.id}`}
                      className="min-w-0 flex-1 truncate hover:underline"
                    >
                      {approval.title}
                    </Link>
                    <span className={APPROVAL_STATUS_META[approval.status].text}>
                      {APPROVAL_STATUS_META[approval.status].label}
                    </span>
                  </li>
                ))}
                {run.task && (
                  <li className="flex flex-wrap gap-x-4 gap-y-1 px-3 py-2 text-muted-foreground">
                    <Link href={`/runs?taskId=${run.task.id}`} className="hover:text-foreground hover:underline">
                      Runs de esta tarea
                    </Link>
                    <Link
                      href={`/approvals?taskId=${run.task.id}&estado=all`}
                      className="hover:text-foreground hover:underline"
                    >
                      Aprobaciones de esta tarea
                    </Link>
                  </li>
                )}
              </ul>
            </AgentPanel>
          )}

          {run.output && (
            <AgentPanel title="Salida">
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words px-3 py-2 font-mono text-[11px] leading-relaxed">
                {run.output}
              </pre>
            </AgentPanel>
          )}

          {run.input !== null && run.input !== undefined && (
            <details className="rounded-md border border-border bg-card">
              <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Entrada</summary>
              <pre className="max-h-80 overflow-auto border-t border-border px-3 py-2 font-mono text-[11px] leading-relaxed">
                {JSON.stringify(run.input, null, 2)}
              </pre>
            </details>
          )}
        </>,
      )}

      {panel('logs', <RunLogs logs={logs} total={total} live={live} visible={tab === 'logs'} />)}
      {panel('artefactos', <RunArtifacts artifacts={detail.artifacts} />)}
      {panel(
        'actividad',
        <RunActivity run={run} artifacts={detail.artifacts} approvals={approvals} />,
      )}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="truncate">{children}</dd>
    </div>
  );
}
