'use client';

import { AlertTriangle, ChevronRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { StatusIcon } from '@/components/tasks/task-icons';
import { TaskRow } from '@/components/tasks/task-row';
import type { QuickAction, TaskRowActions } from '@/components/tasks/task-row-actions';
import { OPEN_TASK_STATUSES, TASK_STATUSES, TASK_STATUS_META } from '@/lib/constants';
import { formatDueLabel, todayIso } from '@/lib/dates';
import type { TaskDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

export type TaskGrouping = 'status' | 'today' | 'date' | 'day';

export type TaskSection = {
  key: string;
  title: string;
  icon?: ReactNode;
  tone?: 'danger';
  items: TaskDTO[];
  /** Starts folded: finished work stays out of the way until asked for. */
  folded?: boolean;
  quick?: QuickAction[];
};

function bySortOrder(a: TaskDTO, b: TaskDTO) {
  return a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt);
}

/** Dates first, then the time inside the day, then the manual order. */
function byDueThenSort(a: TaskDTO, b: TaskDTO) {
  if (a.dueDate !== b.dueDate) {
    if (!a.dueDate) return 1;
    if (!b.dueDate) return -1;
    return a.dueDate.localeCompare(b.dueDate);
  }
  if (a.dueTime !== b.dueTime) {
    if (!a.dueTime) return 1;
    if (!b.dueTime) return -1;
    return a.dueTime.localeCompare(b.dueTime);
  }
  return bySortOrder(a, b);
}

/**
 * One section per status with tasks in it, for Tareas. The order inside each
 * one is the caller's, so the sort picker applies.
 */
export function statusSections(tasks: TaskDTO[]): TaskSection[] {
  return TASK_STATUSES.map((status) => ({
    key: status,
    title: TASK_STATUS_META[status].label,
    icon: <StatusIcon status={status} />,
    items: tasks.filter((task) => task.status === status),
  }));
}

/**
 * Turns a flat task list into the sections each screen wants to show.
 *
 * Pure and client-side: the same list can be regrouped without asking the
 * server for anything.
 */
export function groupTasks(
  tasks: TaskDTO[],
  grouping: TaskGrouping,
  day?: string,
): TaskSection[] {
  const open = tasks.filter((task) => OPEN_TASK_STATUSES.includes(task.status));

  if (grouping === 'status') {
    const quick: QuickAction[] = ['today', 'tomorrow', 'project', 'priority'];
    const statuses = OPEN_TASK_STATUSES.filter((status) =>
      open.some((task) => task.status === status),
    );
    const pending: TaskSection[] =
      statuses.length > 1
        ? statuses.map((status) => ({
            key: status,
            title: TASK_STATUS_META[status].label,
            icon: <StatusIcon status={status} />,
            items: open.filter((task) => task.status === status).sort(bySortOrder),
            quick,
          }))
        : [{ key: 'open', title: 'Por procesar', items: [...open].sort(bySortOrder), quick }];

    return [
      ...pending,
      {
        key: 'closed',
        title: 'Completadas y canceladas',
        items: tasks.filter((task) => !OPEN_TASK_STATUSES.includes(task.status)).sort(bySortOrder),
        folded: true,
      },
    ];
  }

  if (grouping === 'today') {
    const today = todayIso();
    const due = open.filter((task) => task.dueDate === today);

    return [
      {
        key: 'overdue',
        title: 'Vencidas',
        icon: <AlertTriangle className="size-3.5 text-destructive" />,
        tone: 'danger' as const,
        items: open
          .filter((task) => task.dueDate !== null && task.dueDate < today)
          .sort(byDueThenSort),
        quick: ['tomorrow'],
      },
      {
        key: 'in_progress',
        title: 'En curso',
        icon: <StatusIcon status="in_progress" />,
        items: due.filter((task) => task.status === 'in_progress').sort(byDueThenSort),
      },
      {
        key: 'today',
        title: 'Pendientes',
        items: due.filter((task) => task.status !== 'in_progress').sort(byDueThenSort),
        quick: ['tomorrow'],
      },
      {
        key: 'unscheduled',
        title: 'Sin fecha',
        items: open.filter((task) => !task.dueDate).sort(bySortOrder),
      },
      {
        key: 'done',
        title: 'Completadas hoy',
        icon: <StatusIcon status="done" />,
        items: tasks.filter((task) => task.status === 'done').sort(byDueThenSort),
        folded: true,
      },
    ];
  }

  if (grouping === 'day') {
    return [
      {
        key: day ?? 'day',
        title: day ? formatDueLabel(day) : 'Tareas',
        items: tasks.filter((task) => task.dueDate === day).sort(byDueThenSort),
      },
    ];
  }

  const byDate = new Map<string, TaskDTO[]>();
  for (const task of tasks) {
    if (!task.dueDate) continue;
    const bucket = byDate.get(task.dueDate) ?? [];
    bucket.push(task);
    byDate.set(task.dueDate, bucket);
  }

  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, items]) => ({ key: date, title: formatDueLabel(date), items: items.sort(byDueThenSort) }));
}

export function TaskSections({
  sections,
  onOpen,
  onToggleDone,
  showProject = true,
  selectedId,
  actions,
  emptyTitle = 'No hay nada por aquí',
  emptyDescription,
}: {
  sections: TaskSection[];
  onOpen: (task: TaskDTO) => void;
  onToggleDone: (task: TaskDTO) => void;
  showProject?: boolean;
  selectedId?: string;
  actions?: TaskRowActions;
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const visible = sections.filter((section) => section.items.length > 0);

  if (visible.length === 0) {
    return (
      <div className="grid place-items-center px-6 py-24 text-center">
        <p className="text-sm font-medium">{emptyTitle}</p>
        {emptyDescription && (
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">{emptyDescription}</p>
        )}
      </div>
    );
  }

  return (
    <div>
      {visible.map((section) => {
        const folded = toggled[section.key] ?? section.folded ?? false;

        return (
          <section key={section.key} aria-label={section.title}>
            <header className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
              <h2>
                <button
                  type="button"
                  onClick={() => setToggled((state) => ({ ...state, [section.key]: !folded }))}
                  aria-expanded={!folded}
                  className={cn(
                    'flex h-8 w-full items-center gap-2 px-3 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                    section.tone === 'danger' ? 'text-destructive' : 'text-muted-foreground',
                  )}
                >
                  <ChevronRight
                    className={cn('size-3 transition-transform', !folded && 'rotate-90')}
                    aria-hidden
                  />
                  {section.icon}
                  {section.title}
                  <span className="font-normal tabular-nums text-muted-foreground">
                    {section.items.length}
                  </span>
                </button>
              </h2>
            </header>

            {!folded &&
              section.items.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  onOpen={onOpen}
                  onToggleDone={onToggleDone}
                  showProject={showProject}
                  selected={task.id === selectedId}
                  actions={actions}
                  quick={section.quick}
                />
              ))}
          </section>
        );
      })}
    </div>
  );
}
