'use client';

import { Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { PageToolbar, ToolbarSearch } from '@/components/shell/page-toolbar';
import { Segmented } from '@/components/shared/segmented';
import { assigneeKey, assigneeOptions, UNASSIGNED } from '@/components/tasks/assignee';
import { TaskBoard } from '@/components/tasks/task-board';
import { TaskComposer } from '@/components/tasks/task-composer';
import { FilterChips, FilterMenu, type TaskFilter } from '@/components/tasks/task-filters';
import { statusSections, TaskSections } from '@/components/tasks/task-sections';
import { useTaskDetail } from '@/components/tasks/use-task-detail';
import { useTasks } from '@/components/tasks/use-tasks';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { api } from '@/lib/api-client';
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_META,
  TASK_STATUSES,
  TASK_STATUS_META,
} from '@/lib/constants';
import type { TaskDTO, LabelDTO, ProjectDTO } from '@/lib/types';

const ALL = '__all__';
const OPEN = '__open__';

const SORTS = [
  { value: 'manual', label: 'Manual' },
  { value: 'dueDate', label: 'Fecha' },
  { value: 'priority', label: 'Prioridad' },
  { value: 'created', label: 'Recientes' },
] as const;

const PRIORITY_RANK: Record<string, number> = {
  urgent: 0,
  high: 1,
  normal: 2,
  low: 3,
  none: 4,
};

export function TasksView({
  initialTasks,
  projects,
  initialLabels,
  project,
}: {
  initialTasks: TaskDTO[];
  projects: ProjectDTO[];
  initialLabels: LabelDTO[];
  /** The «Tareas» tab of a project: no project filter, and the board is its own tab. */
  project?: ProjectDTO;
}) {
  const { tasks, update, create, remove, move } = useTasks(initialTasks);
  const panel = useTaskDetail({ tasks, projects, labels: initialLabels, update, remove });

  const [view, setView] = useState<'list' | 'board'>('list');
  const [query, setQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState<string>(ALL);
  const [assigneeFilter, setAssigneeFilter] = useState<string>(ALL);
  const [priorityFilter, setPriorityFilter] = useState<string>(ALL);
  const [statusFilter, setStatusFilter] = useState<string>(OPEN);
  const [sort, setSort] = useState<(typeof SORTS)[number]['value']>('manual');

  const [composerOpen, setComposerOpen] = useState(false);

  /**
   * Deep link from the command palette: `/tasks?tarea=<id>`.
   *
   * Runs once on mount and reads the query from `window` rather than
   * `useSearchParams`, which keeps the page free of a Suspense boundary. The
   * parameter is cleared afterwards so a manual reload does not reopen the
   * panel.
   */
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('tarea');
    if (!id) return;

    const local = tasks.find((item) => item.id === id);
    if (local) {
      panel.open(local);
    } else {
      // Subtasks and filtered-out tasks are not in the loaded page.
      api
        .get<{ task: TaskDTO }>(`/api/tasks/${id}`)
        .then((data) => panel.open(data.task))
        .catch(() => undefined);
    }

    window.history.replaceState(null, '', '/tasks');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount only
  }, []);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();

    const result = tasks.filter((task) => {
      if (needle) {
        const haystack = `${task.title} ${task.description ?? ''}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }

      if (assigneeFilter !== ALL && assigneeKey(task) !== assigneeFilter) return false;

      if (projectFilter === UNASSIGNED) {
        if (task.projectId !== null) return false;
      } else if (projectFilter !== ALL && task.projectId !== projectFilter) {
        return false;
      }

      if (priorityFilter !== ALL && task.priority !== priorityFilter) return false;

      if (statusFilter === OPEN) {
        if (task.status === 'done' || task.status === 'cancelled') return false;
      } else if (statusFilter !== ALL && task.status !== statusFilter) {
        return false;
      }

      return true;
    });

    return result.sort((a, b) => {
      switch (sort) {
        case 'dueDate':
          if (!a.dueDate && !b.dueDate) return 0;
          if (!a.dueDate) return 1;
          if (!b.dueDate) return -1;
          return a.dueDate.localeCompare(b.dueDate);
        case 'priority':
          return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        case 'created':
          return b.createdAt.localeCompare(a.createdAt);
        default:
          return a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt);
      }
    });
  }, [tasks, query, projectFilter, assigneeFilter, priorityFilter, statusFilter, sort]);

  async function handleToggleDone(target: TaskDTO) {
    const next = target.status === 'done' ? 'todo' : 'done';
    await panel.update(target.id, { status: next }, { silent: true });
  }

  const filters: TaskFilter[] = [
    {
      label: 'Estado',
      value: statusFilter,
      neutral: OPEN,
      options: [
        { value: OPEN, label: 'Abiertas' },
        { value: ALL, label: 'Todas' },
        ...TASK_STATUSES.map((value) => ({ value, label: TASK_STATUS_META[value].label })),
      ],
      onChange: setStatusFilter,
    },
    {
      label: 'Prioridad',
      value: priorityFilter,
      neutral: ALL,
      options: [
        { value: ALL, label: 'Todas' },
        ...TASK_PRIORITIES.filter((value) => value !== 'none').map((value) => ({
          value,
          label: TASK_PRIORITY_META[value].label,
        })),
      ],
      onChange: setPriorityFilter,
    },
    {
      label: 'Responsable',
      value: assigneeFilter,
      neutral: ALL,
      options: [{ value: ALL, label: 'Todos' }, ...assigneeOptions(tasks)],
      onChange: setAssigneeFilter,
    },
    ...(project
      ? []
      : [
          {
            label: 'Proyecto',
            value: projectFilter,
            neutral: ALL,
            options: [
              { value: ALL, label: 'Todos' },
              { value: UNASSIGNED, label: 'Sin proyecto' },
              ...projects.map((item) => ({ value: item.id, label: item.name })),
            ],
            onChange: setProjectFilter,
          },
        ]),
  ];

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <PageToolbar>
          <ToolbarSearch
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar tareas…"
            aria-label="Buscar tareas"
          />
          <FilterMenu filters={filters} />

          <Select
            value={sort}
            onValueChange={(value) => setSort(value as (typeof SORTS)[number]['value'])}
          >
            <SelectTrigger className="h-control-lg w-auto gap-1.5 text-xs sm:h-control" aria-label="Ordenar por">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORTS.map((option) => (
                <SelectItem key={option.value} value={option.value} className="text-xs">
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {!project && (
            <Segmented
              label="Vista"
              value={view}
              options={[
                { value: 'list', label: 'Lista' },
                { value: 'board', label: 'Tablero' },
              ]}
              onChange={(value) => setView(value as 'list' | 'board')}
            />
          )}

          <Button
            size="sm"
            className="ml-auto h-control-lg gap-1.5 whitespace-nowrap sm:h-control"
            onClick={() => setComposerOpen(true)}
          >
            <Plus className="size-4" />
            Nueva tarea
          </Button>

          <div className="flex w-full flex-wrap gap-1.5 empty:hidden">
            <FilterChips filters={filters} />
          </div>
        </PageToolbar>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {view === 'list' ? (
            <TaskSections
              sections={statusSections(filtered)}
              selectedId={panel.selected?.id}
              onOpen={panel.open}
              onToggleDone={handleToggleDone}
              showProject={!project}
              actions={{
                projects,
                onUpdate: (target, patch) => void panel.update(target.id, patch),
                onDelete: (target) => void panel.remove(target.id),
              }}
              emptyTitle="No hay tareas que coincidan"
              emptyDescription="Ajusta los filtros o crea una tarea nueva."
            />
          ) : (
            <TaskBoard
              tasks={filtered}
              projects={projects}
              selectedId={panel.selected?.id}
              onOpen={panel.open}
              onMove={(id, status, index) => void move(id, status, index)}
              onUpdate={(target, patch) => void panel.update(target.id, patch)}
              onDelete={(target) => void panel.remove(target.id)}
            />
          )}
        </div>
      </div>

      {panel.detail}

      <TaskComposer
        open={composerOpen}
        onOpenChange={setComposerOpen}
        projects={projects}
        labels={panel.labels}
        defaultStatus="todo"
        defaultProjectId={project?.id ?? null}
        onCreate={create}
        onCreateLabel={panel.createLabel}
      />
    </div>
  );
}
