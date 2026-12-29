'use client';

import { Zap } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { Panel, useWideScreen } from '@/components/notes/panel';
import { ScopeChip } from '@/components/shared/scope-chip';
import { TaskDetailSheet } from '@/components/tasks/task-detail-sheet';
import { groupTasks, TaskSections, type TaskGrouping } from '@/components/tasks/task-sections';
import { UpcomingCalendar } from '@/components/tasks/upcoming-calendar';
import { useTasks, type TaskPatch } from '@/components/tasks/use-tasks';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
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
  labels: initialLabels,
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
  const router = useRouter();
  const { tasks, update, remove } = useTasks(initialTasks);
  const wide = useWideScreen();

  const [labels, setLabels] = useState(initialLabels);
  const [selected, setSelected] = useState<TaskDTO | null>(null);
  /** Counts openings, so a folded panel unfolds even for the same task. */
  const [opened, setOpened] = useState(0);
  /** Próximas only: null lists every date. */
  const [day, setDay] = useState<string | null>(null);

  useEffect(() => {
    setLabels(initialLabels);
  }, [initialLabels]);

  // The panel shows the latest version of the task. Once it has been triaged out
  // of this list, the last copy stays, so the panel does not vanish mid-edit.
  useEffect(() => {
    setSelected((current) =>
      current ? (tasks.find((task) => task.id === current.id) ?? current) : null,
    );
  }, [tasks]);

  const sections = useMemo(
    () => groupTasks(tasks, day ? 'day' : grouping, day ?? undefined),
    [tasks, grouping, day],
  );

  function open(task: TaskDTO) {
    setSelected(task);
    setOpened((count) => count + 1);
  }

  async function handleUpdate(id: string, patch: TaskPatch, options?: { silent?: boolean }) {
    const updated = await update(id, patch, options);
    if (updated) setSelected((current) => (current?.id === id ? updated : current));
    return updated;
  }

  async function handleDelete(id: string) {
    const ok = await remove(id);
    if (ok) setSelected((current) => (current?.id === id ? null : current));
    return ok;
  }

  async function handleCreateLabel(name: string): Promise<LabelDTO | null> {
    try {
      const { label } = await api.post<{ label: LabelDTO }>('/api/labels', { name });
      setLabels((previous) =>
        previous.some((item) => item.id === label.id) ? previous : [...previous, label],
      );
      router.refresh();
      return label;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo crear la etiqueta');
      return null;
    }
  }

  const detail = {
    task: selected,
    projects,
    labels,
    onClose: () => setSelected(null),
    onUpdate: handleUpdate,
    onDelete: handleDelete,
    onCreateLabel: handleCreateLabel,
    onOpenTask: open,
    onChanged: () => router.refresh(),
  };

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
              <p className="text-[11px] text-muted-foreground">{summarize(tasks, grouping)}</p>
            </div>
            <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={openCapture}>
              <Zap className="size-3.5" />
              Capturar
              <kbd className="hidden rounded bg-muted px-1 font-mono text-[10px] text-muted-foreground sm:inline">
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

      {!wide ? (
        <TaskDetailSheet {...detail} />
      ) : (
        selected && (
          <Panel
            id="task-detail"
            label="detalle de la tarea"
            side="right"
            initialWidth={380}
            min={320}
            max={520}
            reveal={`${selected.id}:${opened}`}
            open={false}
            onOpenChange={() => undefined}
          >
            {/* Keyed by task, so a draft can never be saved onto another one. */}
            <TaskDetailSheet key={selected.id} docked {...detail} />
          </Panel>
        )
      )}
    </div>
  );
}
