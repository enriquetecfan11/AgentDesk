'use client';

import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { useState, type KeyboardEvent, type ReactNode } from 'react';

import { HomePanel, PanelEmpty, PanelLink } from '@/components/home/home-panel';
import { TaskRow } from '@/components/tasks/task-row';
import type { QuickAction } from '@/components/tasks/task-row-actions';
import { useTaskDetail } from '@/components/tasks/use-task-detail';
import { useTasks } from '@/components/tasks/use-tasks';
import { OPEN_TASK_STATUSES } from '@/lib/constants';
import { todayIso } from '@/lib/dates';
import type { LabelDTO, ProjectDTO, TaskDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

const ROWS = 7;
const TALL_ROWS = 10;

type Tab = 'today' | 'upcoming' | 'inbox';

/** Date, then time inside the day, then the manual order. */
const byDue = (a: TaskDTO, b: TaskDTO) =>
  a.dueDate!.localeCompare(b.dueDate!) ||
  (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99') ||
  a.sortOrder - b.sortOrder;

/**
 * The frame of Inicio: the counters, the grid, «Mi trabajo» and the task panel.
 * The other panels arrive rendered from the server.
 *
 * One task collection feeds the three tabs, split by the same rules as Hoy,
 * Próximas and Inbox, so re-dating a task moves it from one to another at once.
 */
export function HomeView({
  initialTasks,
  projects,
  labels,
  attentionCount,
  activeRunCount,
  panels,
}: {
  initialTasks: TaskDTO[];
  projects: ProjectDTO[];
  labels: LabelDTO[];
  attentionCount: number;
  activeRunCount: number;
  panels: ReactNode;
}) {
  const { tasks, update, remove } = useTasks(initialTasks);
  const {
    selected,
    open,
    update: handleUpdate,
    remove: handleDelete,
    detail,
  } = useTaskDetail({ tasks, projects, labels, update, remove });
  const [tab, setTab] = useState<Tab>('today');

  const today = todayIso();
  const isOpen = (task: TaskDTO) => OPEN_TASK_STATUSES.includes(task.status);
  const opened = tasks.filter(isOpen);

  // Overdue first: they are the oldest dates.
  const daily = opened.filter((task) => task.dueDate !== null && task.dueDate <= today).sort(byDue);
  const overdue = daily.filter((task) => task.dueDate! < today).length;
  const doneToday = tasks.filter(
    (task) => task.status === 'done' && task.dueDate !== null && task.dueDate <= today,
  ).length;

  const tabs: {
    id: Tab;
    label: string;
    items: TaskDTO[];
    href: string;
    empty: string;
    quick: QuickAction[];
  }[] = [
    {
      id: 'today',
      label: 'Hoy',
      items: daily,
      href: '/today',
      empty: 'Nada pendiente para hoy.',
      quick: [],
    },
    {
      id: 'upcoming',
      label: 'Próximas',
      items: opened.filter((task) => task.dueDate !== null && task.dueDate > today).sort(byDue),
      href: '/upcoming',
      empty: 'No hay nada programado.',
      quick: [],
    },
    {
      id: 'inbox',
      label: 'Inbox',
      items: opened
        .filter((task) => !task.dueDate && !task.projectId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      href: '/inbox',
      empty: 'Nada pendiente de clasificar.',
      quick: ['today'],
    },
  ];
  const current = tabs.find((item) => item.id === tab)!;

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = tabs[(tabs.indexOf(current) + step + tabs.length) % tabs.length];
    setTab(next.id);
    event.currentTarget.querySelector<HTMLButtonElement>(`#home-tab-${next.id}`)?.focus();
  }

  const counters: {
    label: string;
    value: number;
    alert?: boolean;
    tab?: Tab;
    href?: string;
  }[] = [
    { label: 'Vencidas', value: overdue, alert: overdue > 0, tab: 'today' },
    { label: 'Para hoy', value: daily.length - overdue, tab: 'today' },
    { label: 'Próximas', value: tabs[1].items.length, tab: 'upcoming' },
    { label: 'Inbox', value: tabs[2].items.length, tab: 'inbox' },
    {
      label: 'Por atender',
      value: attentionCount,
      alert: attentionCount > 0,
      href: '#atencion',
    },
    { label: 'En ejecución', value: activeRunCount, href: '#observabilidad' },
  ];

  const counterClass =
    'flex h-full w-full items-baseline gap-1.5 bg-background px-2.5 py-1 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring';

  return (
    <div className="flex h-full min-h-0">
      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="flex w-full flex-col gap-3 p-3 fit:h-full fit:min-h-0">
          <header className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex items-baseline gap-2">
              <h1 className="text-base font-semibold tracking-tight">Inicio</h1>
              <p className="text-[11px] text-muted-foreground" suppressHydrationWarning>
                {format(new Date(), "EEEE, d 'de' MMMM", { locale: es })}
              </p>
            </div>

            <ul
              aria-label="Resumen"
              className="grid w-full grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border sm:grid-cols-3 lg:ml-auto lg:flex lg:w-auto"
            >
              {counters.map((item) => {
                const content = (
                  <>
                    <span
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        item.alert && 'text-destructive',
                        item.value === 0 && 'text-muted-foreground',
                      )}
                    >
                      {item.value}
                    </span>
                    <span className="truncate text-[11px] text-muted-foreground">{item.label}</span>
                  </>
                );

                return (
                  <li key={item.label}>
                    {item.href ? (
                      <a href={item.href} className={counterClass}>
                        {content}
                      </a>
                    ) : (
                      <button type="button" onClick={() => setTab(item.tab!)} className={counterClass}>
                        {content}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </header>

          <div className="grid gap-3 lg:grid-cols-2 fit:min-h-0 fit:flex-1 fit:grid-cols-12 fit:grid-rows-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <HomePanel
              id="trabajo"
              title="Mi trabajo"
              className="lg:col-span-2 fit:col-span-5"
              header={
                <>
                  <h2 className="truncate text-xs font-semibold">Mi trabajo</h2>
                  <div
                    role="tablist"
                    aria-label="Mi trabajo"
                    onKeyDown={move}
                    className="ml-auto flex gap-0.5"
                  >
                    {tabs.map((item) => (
                      <button
                        key={item.id}
                        id={`home-tab-${item.id}`}
                        type="button"
                        role="tab"
                        aria-selected={item.id === tab}
                        aria-controls="home-tabpanel"
                        tabIndex={item.id === tab ? 0 : -1}
                        onClick={() => setTab(item.id)}
                        className={cn(
                          'flex h-7 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          item.id === tab && 'bg-background font-medium text-foreground shadow-sm',
                        )}
                      >
                        {item.label}
                        <span className="tabular-nums opacity-70">{item.items.length}</span>
                      </button>
                    ))}
                  </div>
                </>
              }
              footer={
                <>
                  {tab === 'today' && doneToday > 0 && (
                    <span className="text-[11px] text-muted-foreground">
                      {doneToday === 1 ? '1 completada' : `${doneToday} completadas`} hoy
                    </span>
                  )}
                  <span className="ml-auto">
                    <PanelLink href={current.href}>Abrir {current.label}</PanelLink>
                  </span>
                </>
              }
            >
              <div id="home-tabpanel" role="tabpanel" aria-labelledby={`home-tab-${tab}`}>
                {current.items.length === 0 ? (
                  <PanelEmpty>{current.empty}</PanelEmpty>
                ) : (
                  current.items.slice(0, TALL_ROWS).map((task, index) => (
                    <div
                      key={task.id}
                      className={cn(
                        'border-b border-border/70 [&>div]:border-b-0',
                        index >= ROWS && 'hidden tall:block',
                      )}
                    >
                      <TaskRow
                        task={task}
                        onOpen={open}
                        onToggleDone={(item) =>
                          void handleUpdate(item.id, { status: 'done' }, { silent: true })
                        }
                        selected={task.id === selected?.id}
                        actions={{
                          projects,
                          onUpdate: (item, patch) => void handleUpdate(item.id, patch),
                          onDelete: (item) => void handleDelete(item.id),
                        }}
                        quick={current.quick}
                      />
                    </div>
                  ))
                )}
              </div>
            </HomePanel>

            {panels}
          </div>
        </div>
      </div>

      {detail}
    </div>
  );
}
