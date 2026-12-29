'use client';

import { Zap } from 'lucide-react';
import { useMemo, useState } from 'react';

import { ScopeChip } from '@/components/shared/scope-chip';
import { groupTasks, TaskSections, type TaskGrouping } from '@/components/tasks/task-sections';
import { UpcomingCalendar } from '@/components/tasks/upcoming-calendar';
import { useTaskDetail } from '@/components/tasks/use-task-detail';
import { useTasks } from '@/components/tasks/use-tasks';
import { Button } from '@/components/ui/button';
import { OPEN_TASK_STATUSES } from '@/lib/constants';
import { formatDueLabel, todayIso } from '@/lib/dates';
import { openCapture } from '@/lib/events';
import type { LabelDTO, ProjectDTO, TaskDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

function summarize(tasks: TaskDTO[], grouping: TaskGrouping): string {
  const open = tasks.filter((task) => OPEN_TASK_STATUSES.includes(task.status));

  if (grouping === 'status') {
    return open.length === 0
      ? 'Nada pendiente de clasificar.'
      : `${plural(open.length, 'tarea')} sin proyecto ni fecha.`;
  }

  if (grouping === 'today') {
    const today = todayIso();
    const overdue = open.filter((task) => task.dueDate !== null && task.dueDate < today).length;
    if (open.length === 0) return 'Nada pendiente para hoy.';
    return `${plural(open.length, 'tarea')} para hoy${
      overdue > 0 ? `, ${plural(overdue, 'vencida')}` : ''
    }.`;
  }

  return open.length === 0 ? 'Nada programado.' : `${plural(open.length, 'tarea')} con fecha.`;
}

/**
 * Shared frame of Inbox, Hoy and Próximas.
 *
 * One owner for the task collection, the selection and the detail panel; the
 * pages only choose how the list is grouped, and whether the month grid is
 * shown beside it.
 */
export function TaskWorkspace({
  title,
  initialTasks,
  projects,
  labels,
  grouping,
  withCalendar = false,
  emptyTitle,
  emptyDescription,
}: {
  title: string;
  initialTasks: TaskDTO[];
  projects: ProjectDTO[];
  labels: LabelDTO[];
  grouping: TaskGrouping;
  withCalendar?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  const { tasks, update, remove } = useTasks(initialTasks);
  const {
    selected,
    open,
    update: handleUpdate,
    remove: handleDelete,
    detail,
  } = useTaskDetail({ tasks, projects, labels, update, remove });
  /** Próximas only: null lists every date. */
  const [day, setDay] = useState<string | null>(null);

  const sections = useMemo(
    () => groupTasks(tasks, day ? 'day' : grouping, day ?? undefined),
    [tasks, grouping, day],
  );

  const list = (
    <TaskSections
      sections={sections}
      selectedId={selected?.id}
      onOpen={open}
      onToggleDone={(task) =>
        void handleUpdate(
          task.id,
          { status: task.status === 'done' ? 'todo' : 'done' },
          { silent: true },
        )
      }
      actions={{
        projects,
        onUpdate: (task, patch) => void handleUpdate(task.id, patch),
        onDelete: (task) => void handleDelete(task.id),
      }}
      emptyTitle={day ? `Nada para ${formatDueLabel(day).toLowerCase()}` : emptyTitle}
      emptyDescription={day ? undefined : emptyDescription}
    />
  );

  return (
    <div className="flex h-full min-h-0">
      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className={cn('mx-auto w-full px-3 py-4', withCalendar ? 'max-w-5xl' : 'max-w-3xl')}>
          <header className="mb-3 flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <h1 className="text-base font-semibold tracking-tight">{title}</h1>
              <p className="text-2xs text-muted-foreground">{summarize(tasks, grouping)}</p>
            </div>
            <Button variant="outline" size="sm" className="h-control gap-1.5 text-xs" onClick={openCapture}>
              <Zap className="size-3.5" />
              Capturar
              <kbd className="hidden rounded-sm bg-muted px-1 font-mono text-3xs text-muted-foreground sm:inline">
                C
              </kbd>
            </Button>
          </header>

          {withCalendar ? (
            <div className="flex flex-col gap-3 xl:flex-row xl:items-start">
              <div className="border-b border-border pb-3 xl:sticky xl:top-4 xl:w-64 xl:shrink-0 xl:border-b-0 xl:pb-0">
                <UpcomingCalendar tasks={tasks} selectedDay={day} onSelectDay={setDay} />
              </div>
              <div className="min-w-0 flex-1 border-border xl:border-l xl:pl-3">
                {day && (
                  <div className="mb-2">
                    <ScopeChip
                      label={`Solo ${formatDueLabel(day).toLowerCase()}`}
                      onClear={() => setDay(null)}
                    />
                  </div>
                )}
                {list}
              </div>
            </div>
          ) : (
            list
          )}
        </div>
      </div>

      {detail}
    </div>
  );
}
