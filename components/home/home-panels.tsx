import Link from 'next/link';

import { StatusBadge } from '@/components/agents/agent-state';
import { formatCountdown } from '@/components/approvals/countdown';
import { HomePanel, PanelEmpty, PanelLink, rowLimit } from '@/components/home/home-panel';
import { ActivityLines } from '@/components/shared/activity-feed';
import { RISK_META, RUN_STATUS_META } from '@/lib/constants';
import { formatRelative } from '@/lib/dates';
import type {
  ActivityDTO,
  AgentDTO,
  ApprovalDTO,
  NoteListItemDTO,
  NoteRef,
  RunDTO,
} from '@/lib/types';
import { cn } from '@/lib/utils';
import type { VaultProposalDTO } from '@/lib/vault/types';

const ROW =
  'flex h-11 flex-col justify-center border-b border-border/70 px-3 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring';
const META = 'flex items-center gap-2 text-[11px] text-muted-foreground';
/** The most rows of «Requiere atención» and «Agentes», on the tallest screens. */
const PANEL_ROWS = 9;

type AttentionItem = {
  key: string;
  href: string;
  title: string;
  kind: string;
  detail: string;
  dot: string;
};

function RunRow({ run, className }: { run: RunDTO; className?: string }) {
  const meta = RUN_STATUS_META[run.status];
  const title = run.task?.title ?? `Sin tarea · ${run.id.slice(0, 8)}`;
  const error = run.status === 'failed' ? run.error : null;

  return (
    <li className={className}>
      <Link href={`/runs/${run.id}`} className={cn(ROW, 'w-full min-w-0')}>
        <span className="flex items-center gap-2">
          <span className={cn('size-2 shrink-0 rounded-full', meta.dot)} aria-hidden />
          <span className="min-w-0 flex-1 truncate text-sm">{title}</span>
        </span>
        <span className={cn(META, 'pl-4')}>
          <span className={cn('shrink-0', meta.text)}>{meta.label}</span>
          <span className="shrink-0">{formatRelative(run.createdAt)}</span>
          <span
            className={cn('min-w-0 flex-1 truncate', error && 'text-destructive')}
            title={error ?? undefined}
          >
            {error ?? run.agent?.name}
          </span>
        </span>
      </Link>
    </li>
  );
}

function RunColumn({ title, runs, empty }: { title: string; runs: RunDTO[]; empty: string }) {
  return (
    <div className="min-w-0">
      <h3 className="border-b border-border/70 px-3 py-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      {runs.length === 0 ? (
        <PanelEmpty>{empty}</PanelEmpty>
      ) : (
        <ul>
          {runs.slice(0, 5).map((run, index) => (
            <RunRow key={run.id} run={run} className={index >= 3 ? 'hidden tall:block' : undefined} />
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The panels of Inicio that only read: what requires a person, the agents, the
 * latest activity and the executions. Each is a cell of the grid of `HomeView`.
 */
export function HomePanels({
  approvals,
  proposals,
  notes,
  noteCount,
  conflicts,
  agents,
  activeRuns,
  failedRuns,
  finishedRuns,
  activity,
}: {
  approvals: ApprovalDTO[];
  proposals: VaultProposalDTO[];
  notes: NoteListItemDTO[];
  noteCount: number;
  conflicts: NoteRef[];
  agents: AgentDTO[];
  activeRuns: RunDTO[];
  failedRuns: RunDTO[];
  finishedRuns: RunDTO[];
  activity: ActivityDTO[];
}) {
  const groups: AttentionItem[][] = [
    approvals.map((approval) => ({
      key: approval.id,
      href: `/approvals?id=${approval.id}`,
      title: approval.title,
      kind: `Aprobación · riesgo ${RISK_META[approval.risk].label.toLowerCase()}`,
      detail: [approval.agent?.name, formatCountdown(approval.secondsLeft)]
        .filter(Boolean)
        .join(' · '),
      dot: RISK_META[approval.risk].dot,
    })),
    conflicts.map((note) => ({
      key: note.id,
      href: `/notes?note=${note.id}`,
      title: note.title,
      kind: 'Conflicto',
      detail: 'Sincronización con Obsidian',
      dot: 'bg-red-500',
    })),
    proposals.map((proposal) => ({
      key: proposal.id,
      href: '/notes/vault?view=proposals',
      title: proposal.path,
      kind: 'Propuesta',
      detail: `${proposal.agentName} · ${formatRelative(proposal.createdAt)}`,
      dot: 'bg-sky-500',
    })),
    notes.map((note) => ({
      key: note.id,
      href: `/notes?note=${note.id}`,
      title: note.title,
      kind: 'Nota por revisar',
      detail: formatRelative(note.updatedAt),
      dot: 'bg-amber-500',
    })),
  ];
  // One of each kind in turn, so a long queue of one never hides the others.
  const attention: AttentionItem[] = [];
  for (let i = 0; i < PANEL_ROWS; i += 1) {
    for (const group of groups) if (group[i]) attention.push(group[i]);
  }
  const attentionCount = approvals.length + conflicts.length + proposals.length + noteCount;

  // Whoever has something in hand comes first.
  const busiest = [...agents].sort(
    (a, b) =>
      b.activeRuns - a.activeRuns ||
      b.openDelegations - a.openDelegations ||
      (b.lastRunAt ?? '').localeCompare(a.lastRunAt ?? ''),
  );

  return (
    <>
      <HomePanel
        id="atencion"
        title="Requiere atención"
        count={attentionCount}
        className="fit:col-span-4"
        footer={
          <>
            <PanelLink href="/approvals">Aprobaciones {approvals.length}</PanelLink>
            <PanelLink href="/notes">Notas {noteCount}</PanelLink>
            <PanelLink href="/notes/vault?view=proposals">Propuestas {proposals.length}</PanelLink>
            {conflicts.length > 0 && (
              <span className="text-[11px] text-destructive">Conflictos {conflicts.length}</span>
            )}
          </>
        }
      >
        {attention.length === 0 ? (
          <PanelEmpty>Nada espera tu intervención.</PanelEmpty>
        ) : (
          <ul>
            {attention.slice(0, PANEL_ROWS).map((item, index) => (
              <li key={item.key} className={index >= 7 ? 'hidden tall:block' : undefined}>
                <Link href={item.href} className={ROW}>
                  <span className="flex items-center gap-2">
                    <span className={cn('size-2 shrink-0 rounded-full', item.dot)} aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-sm">{item.title}</span>
                  </span>
                  <span className={cn(META, 'pl-4')}>
                    <span className="shrink-0">{item.kind}</span>
                    <span className="min-w-0 flex-1 truncate">{item.detail}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </HomePanel>

      <HomePanel
        id="agentes"
        title="Agentes"
        count={agents.length}
        className="fit:col-span-3"
        footer={<PanelLink href="/agents">Ver todos los agentes</PanelLink>}
      >
        {agents.length === 0 ? (
          <PanelEmpty>Todavía no hay agentes.</PanelEmpty>
        ) : (
          <ul>
            {busiest.slice(0, PANEL_ROWS).map((agent, index) => (
              <li key={agent.id} className={index >= 7 ? 'hidden tall:block' : undefined}>
                <Link href={`/agents/${agent.id}`} className={ROW}>
                  <span className="flex items-center gap-2 text-[11px]">
                    <span className="min-w-0 flex-1 truncate text-sm">{agent.name}</span>
                    <StatusBadge status={agent.status} />
                  </span>
                  <span className="truncate text-[11px] text-muted-foreground">
                    {[
                      agent.activeRuns > 0 &&
                        (agent.activeRuns === 1 ? '1 run activo' : `${agent.activeRuns} runs activos`),
                      agent.openDelegations > 0 &&
                        (agent.openDelegations === 1
                          ? '1 delegación abierta'
                          : `${agent.openDelegations} delegaciones abiertas`),
                      agent.lastRunAt
                        ? `Último run ${formatRelative(agent.lastRunAt)}`
                        : 'Sin runs',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </HomePanel>

      <HomePanel
        id="actividad"
        title="Actividad reciente"
        className="fit:col-span-5"
        footer={<PanelLink href="/activity">Ver toda la actividad</PanelLink>}
      >
        {activity.length === 0 ? (
          <PanelEmpty>Todavía no hay actividad.</PanelEmpty>
        ) : (
          <div className="py-1">
            <ActivityLines entries={activity} itemClassName={(index) => rowLimit(index, 6, 8)} />
          </div>
        )}
      </HomePanel>

      <HomePanel
        id="observabilidad"
        title="Observabilidad"
        className="fit:col-span-7"
        footer={
          <>
            <PanelLink href="/runs?estado=failed">Ver fallidas</PanelLink>
            <PanelLink href="/runs">Ver todos los runs</PanelLink>
          </>
        }
      >
        <div className="grid sm:grid-cols-2 sm:divide-x sm:divide-border">
          <RunColumn title="Errores" runs={failedRuns} empty="Ninguna ejecución fallida." />
          {/* Open runs first, then the last ones that ended. */}
          <RunColumn
            title="Runs"
            runs={[...activeRuns, ...finishedRuns]}
            empty="Todavía no hay ejecuciones."
          />
        </div>
      </HomePanel>
    </>
  );
}
