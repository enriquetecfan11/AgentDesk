import Link from 'next/link';
import type { ReactNode } from 'react';

import { StatusBadge } from '@/components/agents/agent-state';
import { formatCountdown } from '@/components/approvals/countdown';
import { HomeBlock, HomeEmpty } from '@/components/home/home-block';
import { formatDuration } from '@/components/runs/format';
import { ActivityFeed } from '@/components/shared/activity-feed';
import { RISK_META, RUN_STATUS_META } from '@/lib/constants';
import { formatRelative } from '@/lib/dates';
import type { ActivityDTO, AgentDTO, ApprovalDTO, RunDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

const APPROVALS_SHOWN = 5;
const RUNS_SHOWN = 5;
const AGENTS_SHOWN = 6;

const ROW =
  'block px-3 py-2 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring';

function List({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-border/70">{children}</ul>;
}

function GroupTitle({ children }: { children: ReactNode }) {
  return (
    <p className="pt-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
      {children}
    </p>
  );
}

function RunRow({ run }: { run: RunDTO }) {
  const meta = RUN_STATUS_META[run.status];

  return (
    <li>
      <Link href={`/runs/${run.id}`} className={ROW}>
        <span className="flex items-center gap-2">
          <span className={cn('size-2 shrink-0 rounded-full', meta.dot)} aria-hidden />
          <span className="min-w-0 flex-1 truncate text-sm">
            {run.task?.title ?? `Sin tarea · ${run.id.slice(0, 8)}`}
          </span>
        </span>
        <span className="mt-0.5 flex items-center gap-2 pl-4 text-[11px] text-muted-foreground">
          <span className={cn('shrink-0', meta.text)}>{meta.label}</span>
          <span className="min-w-0 flex-1 truncate">{run.agent?.name ?? '—'}</span>
          {run.durationMs !== null && (
            <span className="shrink-0 tabular-nums">{formatDuration(run.durationMs)}</span>
          )}
          <span className="shrink-0">{formatRelative(run.createdAt)}</span>
        </span>
        {run.status === 'failed' && run.error && (
          <span className="mt-0.5 block truncate pl-4 font-mono text-[11px] text-destructive">
            {run.error}
          </span>
        )}
      </Link>
    </li>
  );
}

/**
 * The right column of Inicio: Mission Control (what waits for a person and what
 * the agents are doing) and Observability (failures, executions and activity).
 */
export function HomeSidebar({
  approvals,
  proposals,
  notesToReview,
  agents,
  activeRuns,
  failedRuns,
  finishedRuns,
  activity,
}: {
  approvals: ApprovalDTO[];
  proposals: number;
  notesToReview: number;
  agents: AgentDTO[];
  activeRuns: RunDTO[];
  failedRuns: RunDTO[];
  finishedRuns: RunDTO[];
  activity: ActivityDTO[];
}) {
  const decisions = approvals.length + proposals + notesToReview;
  // Whoever has something in hand comes first.
  const busiest = [...agents].sort(
    (a, b) =>
      b.activeRuns - a.activeRuns ||
      b.openDelegations - a.openDelegations ||
      (b.lastRunAt ?? '').localeCompare(a.lastRunAt ?? ''),
  );

  return (
    <div className="min-w-0 space-y-3">
      <GroupTitle>Mission Control</GroupTitle>

      <HomeBlock
        id="decisiones"
        title="Decisiones pendientes"
        count={decisions}
        href="/approvals"
        linkLabel="Aprobaciones"
      >
        {decisions === 0 ? (
          <HomeEmpty>Nada esperando tu decisión.</HomeEmpty>
        ) : (
          <List>
            {approvals.slice(0, APPROVALS_SHOWN).map((approval) => (
              <li key={approval.id}>
                <Link href={`/approvals?id=${approval.id}`} className={ROW}>
                  <span className="flex items-center gap-2">
                    <span
                      className={cn('size-2 shrink-0 rounded-full', RISK_META[approval.risk].dot)}
                      aria-hidden
                    />
                    <span className="sr-only">Riesgo {RISK_META[approval.risk].label}.</span>
                    <span className="min-w-0 flex-1 truncate text-sm">{approval.title}</span>
                  </span>
                  <span className="mt-0.5 flex items-center gap-2 pl-4 text-[11px] text-muted-foreground">
                    <span className="min-w-0 flex-1 truncate">
                      {approval.agent?.name ?? '—'} · {approval.tool}
                    </span>
                    <span className="shrink-0">{formatCountdown(approval.secondsLeft)}</span>
                  </span>
                </Link>
              </li>
            ))}
            {approvals.length > APPROVALS_SHOWN && (
              <li>
                <Link href="/approvals" className={cn(ROW, 'text-xs text-muted-foreground')}>
                  {approvals.length - APPROVALS_SHOWN} aprobaciones más
                </Link>
              </li>
            )}
            {proposals > 0 && (
              <li>
                <Link href="/notes/vault?view=proposals" className={cn(ROW, 'text-xs')}>
                  {proposals === 1
                    ? '1 propuesta de agentes sobre los vaults'
                    : `${proposals} propuestas de agentes sobre los vaults`}
                </Link>
              </li>
            )}
            {notesToReview > 0 && (
              <li>
                <Link href="/notes" className={cn(ROW, 'text-xs')}>
                  {notesToReview === 1 ? '1 nota por revisar' : `${notesToReview} notas por revisar`}
                </Link>
              </li>
            )}
          </List>
        )}
      </HomeBlock>

      <HomeBlock
        id="ejecuciones"
        title="Ejecuciones abiertas"
        count={activeRuns.length}
        href="/runs"
        linkLabel="Runs"
      >
        {activeRuns.length === 0 ? (
          <HomeEmpty>Ninguna en cola ni ejecutándose.</HomeEmpty>
        ) : (
          <List>
            {activeRuns.slice(0, RUNS_SHOWN).map((run) => (
              <RunRow key={run.id} run={run} />
            ))}
          </List>
        )}
      </HomeBlock>

      <HomeBlock id="agentes" title="Agentes" count={agents.length} href="/agents">
        {agents.length === 0 ? (
          <HomeEmpty>Todavía no hay agentes.</HomeEmpty>
        ) : (
          <List>
            {busiest.slice(0, AGENTS_SHOWN).map((agent) => (
              <li key={agent.id}>
                <Link href={`/agents/${agent.id}`} className={ROW}>
                  <span className="flex items-center gap-2 text-[11px]">
                    <span className="min-w-0 flex-1 truncate text-sm">{agent.name}</span>
                    <StatusBadge status={agent.status} />
                  </span>
                  <span className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] text-muted-foreground">
                    {agent.activeRuns > 0 && (
                      <span>
                        {agent.activeRuns === 1 ? '1 run activo' : `${agent.activeRuns} runs activos`}
                      </span>
                    )}
                    {agent.openDelegations > 0 && (
                      <span>
                        {agent.openDelegations === 1
                          ? '1 delegación abierta'
                          : `${agent.openDelegations} delegaciones abiertas`}
                      </span>
                    )}
                    <span>
                      {agent.lastRunAt ? `Último run ${formatRelative(agent.lastRunAt)}` : 'Sin runs'}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </List>
        )}
      </HomeBlock>

      <GroupTitle>Observability</GroupTitle>

      <HomeBlock
        id="errores"
        title="Errores recientes"
        tone={failedRuns.length > 0 ? 'danger' : undefined}
        href="/runs?estado=failed"
        linkLabel="Ver fallidas"
      >
        {failedRuns.length === 0 ? (
          <HomeEmpty>Ninguna ejecución fallida.</HomeEmpty>
        ) : (
          <List>
            {failedRuns.map((run) => (
              <RunRow key={run.id} run={run} />
            ))}
          </List>
        )}
      </HomeBlock>

      <HomeBlock id="terminadas" title="Ejecuciones terminadas" href="/runs" linkLabel="Runs">
        {finishedRuns.length === 0 ? (
          <HomeEmpty>Todavía no ha terminado ninguna.</HomeEmpty>
        ) : (
          <List>
            {finishedRuns.map((run) => (
              <RunRow key={run.id} run={run} />
            ))}
          </List>
        )}
      </HomeBlock>

      <HomeBlock id="actividad" title="Actividad reciente" href="/activity">
        {activity.length === 0 ? (
          <HomeEmpty>Todavía no hay actividad.</HomeEmpty>
        ) : (
          <div className="px-3 pt-3">
            <ActivityFeed entries={activity} compact />
          </div>
        )}
      </HomeBlock>
    </div>
  );
}
