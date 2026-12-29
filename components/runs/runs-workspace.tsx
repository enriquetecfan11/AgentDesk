'use client';

import { PlayCircle, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { formatDuration } from '@/components/runs/format';
import { ScopeChip } from '@/components/shared/scope-chip';
import { Segmented } from '@/components/shared/segmented';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { RUN_STATUSES, RUN_STATUS_META } from '@/lib/constants';
import { formatRelative } from '@/lib/dates';
import type { AgentRef, RunDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

const ALL = 'all';
const COLUMNS = 'md:grid-cols-[6.5rem_minmax(0,1fr)_9rem_6rem_7rem_6.5rem] md:items-center';

/**
 * The console of executions.
 *
 * Agent and task are applied by the server (they are in the URL), so a narrowed
 * view can always be widened again. Status and search work on what was loaded.
 */
export function RunsWorkspace({
  runs,
  agents,
  agentId,
  taskId,
  initialStatus,
}: {
  runs: RunDTO[];
  agents: AgentRef[];
  agentId?: string;
  taskId?: string;
  initialStatus?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState(initialStatus ?? ALL);

  useEffect(() => setStatus(initialStatus ?? ALL), [initialStatus]);

  const needle = query.trim().toLowerCase();
  const matching = needle
    ? runs.filter((run) =>
        [run.task?.title, run.agent?.name, run.output, run.error].some((text) =>
          text?.toLowerCase().includes(needle),
        ) || run.id.startsWith(needle),
      )
    : runs;
  const filtered = status === ALL ? matching : matching.filter((run) => run.status === status);

  function url(next: { status?: string; agentId?: string; taskId?: string }) {
    const view = { status, agentId, taskId, ...next };
    const params = new URLSearchParams();
    if (view.status !== ALL) params.set('estado', view.status);
    if (view.agentId) params.set('agentId', view.agentId);
    if (view.taskId) params.set('taskId', view.taskId);
    const search = params.toString();
    return search ? `/runs?${search}` : '/runs';
  }

  function filterStatus(next: string) {
    setStatus(next);
    window.history.replaceState(null, '', url({ status: next }));
  }

  const scopedTask = taskId
    ? (runs.find((run) => run.task?.id === taskId)?.task?.title ?? taskId.slice(0, 8))
    : null;

  return (
    <div className="mx-auto max-w-6xl px-3 py-4 md:px-5">
      <header className="mb-3 flex flex-wrap items-center gap-2">
        <div className="min-w-0">
          <h1 className="text-base font-semibold tracking-tight">Runs</h1>
          <p className="text-[11px] text-muted-foreground">
            {runs.length === 0 ? 'Sin ejecuciones' : `${filtered.length} de ${runs.length}`}
            {runs.length >= 200 && ' · las 200 más recientes'}
          </p>
        </div>
        {scopedTask && (
          <ScopeChip
            label={`Tarea: ${scopedTask}`}
            onClear={() => router.replace(url({ taskId: undefined }))}
          />
        )}
      </header>

      <div className="space-y-2 border-y border-border py-2">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar por tarea, agente, salida, error o id…"
              aria-label="Buscar runs"
              className="h-9 pl-7 text-xs sm:h-8"
            />
          </div>
          <Select
            value={agentId ?? ALL}
            onValueChange={(value) =>
              router.replace(url({ agentId: value === ALL ? undefined : value }))
            }
          >
            <SelectTrigger className="h-8 w-full text-xs sm:w-48" aria-label="Filtrar por agente">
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
        <Segmented
          label="Filtrar por estado"
          value={status}
          onChange={filterStatus}
          options={[
            { value: ALL, label: 'Todos', count: matching.length },
            ...RUN_STATUSES.map((value) => ({
              value,
              label: RUN_STATUS_META[value].label,
              count: matching.filter((run) => run.status === value).length,
            })),
          ]}
        />
      </div>

      {filtered.length === 0 ? (
        <div className="my-3 grid place-items-center rounded-md border border-dashed border-border px-6 py-14 text-center">
          <div className="max-w-md space-y-2">
            <PlayCircle className="mx-auto size-5 text-muted-foreground" />
            <h2 className="text-sm font-medium">
              {runs.length === 0 && !agentId && !taskId ? 'Todavía no hay runs' : 'Ninguno coincide'}
            </h2>
            <p className="text-xs text-muted-foreground">
              Un agente abre un run con <code className="font-mono">POST /api/v1/runs</code>, escribe
              en <code className="font-mono">/logs</code> y lo cierra con{' '}
              <code className="font-mono">PATCH</code>. Aquí aparecen en vivo.
            </p>
          </div>
        </div>
      ) : (
        <div className="my-3 overflow-hidden rounded-md border border-border">
          <div
            aria-hidden
            className={cn(
              'hidden gap-x-3 border-b border-border bg-muted/40 px-3 py-1.5 text-[10px] uppercase tracking-wide text-muted-foreground md:grid',
              COLUMNS,
            )}
          >
            <span>Estado</span>
            <span>Tarea</span>
            <span>Agente</span>
            <span>Duración</span>
            <span>Logs · art.</span>
            <span>Creado</span>
          </div>
          <ul className="divide-y divide-border">
            {filtered.map((run) => {
              const meta = RUN_STATUS_META[run.status];

              return (
                <li key={run.id}>
                  <Link
                    href={`/runs/${run.id}`}
                    className={cn(
                      'flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 text-[11px] text-muted-foreground hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:grid',
                      COLUMNS,
                    )}
                  >
                    <span className={cn('flex items-center gap-1.5 text-xs', meta.text)}>
                      <span
                        className={cn(
                          'size-2 shrink-0 rounded-full',
                          meta.dot,
                          run.status === 'running' && 'animate-pulse',
                        )}
                        aria-hidden
                      />
                      {meta.label}
                    </span>
                    <span className="min-w-0 basis-full truncate text-sm text-foreground max-md:order-first">
                      {run.task?.title ?? (
                        <span className="font-mono text-xs text-muted-foreground">
                          Sin tarea · {run.id.slice(0, 8)}
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 truncate">{run.agent?.name ?? '—'}</span>
                    <span className="tabular-nums">{formatDuration(run.durationMs)}</span>
                    <span className="tabular-nums">
                      {run.logCount} · {run.artifactCount}
                      <span className="md:sr-only"> logs y artefactos</span>
                    </span>
                    <span>{formatRelative(run.createdAt)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
