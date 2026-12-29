'use client';

import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { Zap } from 'lucide-react';
import type { ReactNode } from 'react';

import { HomeBlock, HomeEmpty } from '@/components/home/home-block';
import { TaskRow } from '@/components/tasks/task-row';
import type { QuickAction } from '@/components/tasks/task-row-actions';
import { groupTasks, TaskSections } from '@/components/tasks/task-sections';
import { useTaskDetail } from '@/components/tasks/use-task-detail';
import { useTasks } from '@/components/tasks/use-tasks';
import { Button } from '@/components/ui/button';
import { OPEN_TASK_STATUSES } from '@/lib/constants';
import { todayIso } from '@/lib/dates';
import { openCapture } from '@/lib/events';
import type { LabelDTO, ProjectDTO, TaskDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

const UPCOMING_SHOWN = 8;
const INBOX_SHOWN = 5;

/**
 * The frame of Inicio: the summary, the task blocks and the task panel.
 *
 * One task collection feeds the three blocks, split by the same rules as Hoy,
 * Próximas and Inbox, so re-dating a task moves it from one to another at once.
 */
export function HomeView({
  initialTasks,
  projects,
  labels,
  decisionCount,
  activeRunCount,
  sidebar,
}: {
  initialTasks: TaskDTO[];
  projects: ProjectDTO[];
  labels: LabelDTO[];
  decisionCount: number;
  activeRunCount: number;
  sidebar: ReactNode;
}) {
  const { tasks, update, remove } = useTasks(initialTasks);
  const {
    selected,
    open,
    update: handleUpdate,
    remove: handleDelete,
    detail,
  } = useTaskDetail({ tasks, projects, labels, update, remove });

  const today = todayIso();
  const isOpen = (task: TaskDTO) => OPEN_TASK_STATUSES.includes(task.status);

  const daily = tasks.filter(
    (task) =>
      task.dueDate !== null && task.dueDate <= today && (isOpen(task) || task.status === 'done'),
  );
  const upcoming = tasks
    .filter((task) => isOpen(task) && task.dueDate !== null && task.dueDate > today)
    .sort(
      (a, b) =>
        a.dueDate!.localeCompare(b.dueDate!) ||
        (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99') ||
        a.sortOrder - b.sortOrder,
    );
  const inbox = tasks
    .filter((task) => isOpen(task) && !task.dueDate && !task.projectId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const openDaily = daily.filter(isOpen);
  const overdue = openDaily.filter((task) => task.dueDate! < today).length;

  const rowActions = {
    projects,
    onUpdate: (task: TaskDTO, patch: Parameters<typeof handleUpdate>[1]) =>
      void handleUpdate(task.id, patch),
    onDelete: (task: TaskDTO) => void handleDelete(task.id),
  };
  const toggleDone = (task: TaskDTO) =>
    void handleUpdate(
      task.id,
      { status: task.status === 'done' ? 'todo' : 'done' },
      { silent: true },
    );

  const rows = (items: TaskDTO[], quick: QuickAction[]) =>
    items.map((task) => (
      <TaskRow
        key={task.id}
        task={task}
        onOpen={open}
        onToggleDone={toggleDone}
        selected={task.id === selected?.id}
        actions={rowActions}
        quick={quick}
      />
    ));

  const summary = [
    { href: '#hoy', label: 'Vencidas', value: overdue, alert: overdue > 0 },
    { href: '#hoy', label: 'Para hoy', value: openDaily.length - overdue },
    { href: '#proximas', label: 'Próximas', value: upcoming.length },
    { href: '#inbox', label: 'En el Inbox', value: inbox.length },
    { href: '#decisiones', label: 'Por decidir', value: decisionCount, alert: decisionCount > 0 },
    { href: '#ejecuciones', label: 'Ejecuciones abiertas', value: activeRunCount },
  ];

  return (
    <div className="flex h-full min-h-0">
      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-6xl space-y-3 px-3 py-4 md:px-5">
          <header className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <h1 className="text-base font-semibold tracking-tight">Inicio</h1>
              <p className="text-[11px] text-muted-foreground" suppressHydrationWarning>
                {format(new Date(), "EEEE, d 'de' MMMM", { locale: es })}
              </p>
            </div>
            <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={openCapture}>
              <Zap className="size-3.5" />
              Capturar
              <kbd className="hidden rounded bg-muted px-1 font-mono text-[10px] text-muted-foreground sm:inline">
                C
              </kbd>
            </Button>
          </header>

          <nav aria-label="Resumen">
            <ul className="grid grid-cols-3 gap-px overflow-hidden rounded-md border border-border bg-border lg:grid-cols-6">
              {summary.map((item) => (
                <li key={item.label} className="bg-background">
                  <a
                    href={item.href}
                    className="block h-full px-3 py-1.5 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <span
                      className={cn(
                        'block text-lg font-semibold tabular-nums leading-6',
                        item.alert && 'text-destructive',
                        item.value === 0 && 'text-muted-foreground',
                      )}
                    >
                      {item.value}
                    </span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {item.label}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <div className="min-w-0 space-y-3">
              <HomeBlock
                id="hoy"
                title="Hoy"
                count={openDaily.length}
                href="/today"
                linkLabel="Abrir"
              >
                {daily.length === 0 ? (
                  <HomeEmpty>Nada pendiente para hoy.</HomeEmpty>
                ) : (
                  <TaskSections
                    sections={groupTasks(daily, 'today')}
                    selectedId={selected?.id}
                    onOpen={open}
                    onToggleDone={toggleDone}
                    actions={rowActions}
                  />
                )}
              </HomeBlock>

              <HomeBlock id="proximas" title="Próximas" count={upcoming.length} href="/upcoming">
                {upcoming.length === 0 ? (
                  <HomeEmpty>No hay nada programado.</HomeEmpty>
                ) : (
                  rows(upcoming.slice(0, UPCOMING_SHOWN), [])
                )}
              </HomeBlock>

              <HomeBlock id="inbox" title="Inbox" count={inbox.length} href="/inbox">
                {inbox.length === 0 ? (
                  <HomeEmpty>Nada pendiente de clasificar.</HomeEmpty>
                ) : (
                  rows(inbox.slice(0, INBOX_SHOWN), ['today', 'tomorrow', 'project'])
                )}
              </HomeBlock>
            </div>

            {sidebar}
          </div>
        </div>
      </div>

      {detail}
    </div>
  );
}
