'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { api } from '@/lib/api-client';
import { APPROVAL_STATUS_META, RUN_STATUS_META } from '@/lib/constants';
import { formatRelative } from '@/lib/dates';
import type { ApprovalDTO, RunDTO, TaskDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

const SHOWN = 3;

/** Who has the task, what has run for it and what was asked about it. */
export function TaskRelations({ task }: { task: TaskDTO }) {
  const [runs, setRuns] = useState<RunDTO[]>([]);
  const [approvals, setApprovals] = useState<ApprovalDTO[]>([]);

  useEffect(() => {
    let current = true;
    // Secondary information: failing to load it must not break the task panel.
    api
      .get<{ runs: RunDTO[] }>(`/api/runs?taskId=${task.id}`)
      .then((data) => current && setRuns(data.runs))
      .catch(() => undefined);
    api
      .get<{ approvals: ApprovalDTO[] }>(`/api/approvals?taskId=${task.id}`)
      .then((data) => current && setApprovals(data.approvals))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [task.id, task.updatedAt]);

  const agents = new Map<string, string>();
  if (task.assigneeType === 'agent' && task.assigneeId) {
    agents.set(task.assigneeId, task.assigneeName ?? 'Agente asignado');
  }
  if (task.claimedByAgentId) {
    agents.set(task.claimedByAgentId, task.claimedByAgentName ?? 'Agente con la tarea');
  }

  if (agents.size === 0 && runs.length === 0 && approvals.length === 0) return null;

  return (
    <section className="space-y-2 border-t border-border px-4 py-4 text-xs md:px-5">
      <h2 className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        Relacionado
      </h2>

      {agents.size > 0 && (
        <p className="flex flex-wrap gap-x-3 gap-y-1">
          <span className="text-muted-foreground">Agente</span>
          {[...agents].map(([id, name]) => (
            <Link key={id} href={`/agents/${id}`} className="underline-offset-2 hover:underline">
              {name}
            </Link>
          ))}
        </p>
      )}

      {approvals.length > 0 && (
        <Group title="Aprobaciones" href={`/approvals?taskId=${task.id}&estado=all`} count={approvals.length}>
          {approvals.slice(0, SHOWN).map((approval) => (
            <Row
              key={approval.id}
              href={`/approvals?id=${approval.id}`}
              meta={APPROVAL_STATUS_META[approval.status]}
              title={approval.title}
              at={approval.createdAt}
            />
          ))}
        </Group>
      )}

      {runs.length > 0 && (
        <Group title="Runs" href={`/runs?taskId=${task.id}`} count={runs.length}>
          {runs.slice(0, SHOWN).map((run) => (
            <Row
              key={run.id}
              href={`/runs/${run.id}`}
              meta={RUN_STATUS_META[run.status]}
              title={run.agent?.name ?? run.id.slice(0, 8)}
              at={run.createdAt}
            />
          ))}
        </Group>
      )}
    </section>
  );
}

function Group({
  title,
  href,
  count,
  children,
}: {
  title: string;
  href: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <div>
      <p className="flex items-center justify-between text-muted-foreground">
        <span>{title}</span>
        <Link href={href} className="text-[11px] hover:text-foreground">
          Ver todo ({count})
        </Link>
      </p>
      <ul className="mt-1 divide-y divide-border overflow-hidden rounded-md border border-border">
        {children}
      </ul>
    </div>
  );
}

function Row({
  href,
  meta,
  title,
  at,
}: {
  href: string;
  meta: { label: string; dot: string; text: string };
  title: string;
  at: string;
}) {
  return (
    <li>
      <Link href={href} className="flex items-center gap-2 px-2 py-1.5 hover:bg-muted/50">
        <span className={cn('size-1.5 shrink-0 rounded-full', meta.dot)} aria-hidden />
        <span className={cn('shrink-0', meta.text)}>{meta.label}</span>
        <span className="min-w-0 flex-1 truncate">{title}</span>
        <span className="shrink-0 text-[11px] text-muted-foreground">{formatRelative(at)}</span>
      </Link>
    </li>
  );
}
