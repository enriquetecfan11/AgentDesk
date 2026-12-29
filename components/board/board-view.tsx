'use client';

import { Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { ProjectBoard } from '@/components/board/project-board';
import { PageToolbar, ToolbarSearch } from '@/components/shell/page-toolbar';
import { assigneeKey, assigneeOptions } from '@/components/tasks/assignee';
import { TaskComposer } from '@/components/tasks/task-composer';
import { FilterChips, FilterMenu, type TaskFilter } from '@/components/tasks/task-filters';
import { useTaskDetail } from '@/components/tasks/use-task-detail';
import { useTasks } from '@/components/tasks/use-tasks';
import { Button } from '@/components/ui/button';
import type { TaskStatusValue } from '@/lib/constants';
import type { LabelDTO, ProjectDTO, TaskDTO } from '@/lib/types';

const ALL = '__all__';

/** localStorage key for the last chosen assignee filter. */
const STORAGE_KEY = 'agentdesk.board.assignee';

/**
 * Screen `/board`: a global Kanban with one swimlane per project. With
 * `project`, the same board is the «Tablero» tab of that project.
 *
 * It reuses the task machinery from the Tareas screen (`useTasks` for the
 * optimistic status/order/project moves, the task detail and the composer)
 * and only owns the filters. Live refresh comes from the shared SSE channel,
 * which is what keeps agent holds and moves visible without polling.
 */
export function BoardView({
  initialTasks,
  projects,
  initialLabels,
  project,
}: {
  initialTasks: TaskDTO[];
  projects: ProjectDTO[];
  initialLabels: LabelDTO[];
  project?: ProjectDTO;
}) {
  const { tasks, update, create, remove } = useTasks(initialTasks);
  const panel = useTaskDetail({ tasks, projects, labels: initialLabels, update, remove });

  const [query, setQuery] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState<string>(ALL);

  const [composerOpen, setComposerOpen] = useState(false);

  const assignees = useMemo(() => assigneeOptions(tasks), [tasks]);

  // Restore the last filter once on mount, dropped if nobody matches it now.
  useEffect(() => {
    // The remembered filter belongs to the global board.
    if (project) return;
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (
        saved &&
        (saved === ALL || assignees.some((option) => option.value === saved))
      ) {
        setAssigneeFilter(saved);
      }
    } catch {
      // localStorage may be unavailable; the default filter is fine.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount only
  }, []);

  useEffect(() => {
    if (project) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, assigneeFilter);
    } catch {
      // Non-fatal: the filter simply is not remembered.
    }
  }, [assigneeFilter, project]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();

    return tasks.filter((task) => {
      if (needle) {
        const haystack = `${task.title} ${task.description ?? ''}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }

      if (assigneeFilter !== ALL && assigneeKey(task) !== assigneeFilter) {
        return false;
      }

      return true;
    });
  }, [tasks, query, assigneeFilter]);

  /**
   * Board move: same midpoint scheme as the Tareas board (`sortOrder` becomes
   * the midpoint between the drop neighbours), plus the lane's project so a
   * cross-lane drop re-files the task.
   */
  async function handleMove(
    id: string,
    status: TaskStatusValue,
    index: number,
    projectId: string | null,
  ) {
    const column = filtered
      .filter((task) => task.status === status && task.projectId === projectId && task.id !== id)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));

    const before = column[index - 1];
    const after = column[index];

    let sortOrder: number;
    if (!before && !after) sortOrder = 1;
    else if (!before) sortOrder = after.sortOrder - 1;
    else if (!after) sortOrder = before.sortOrder + 1;
    else sortOrder = (before.sortOrder + after.sortOrder) / 2;

    await panel.update(id, { status, projectId, sortOrder }, { silent: true });
  }

  const filters: TaskFilter[] = [
    {
      label: 'Responsable',
      value: assigneeFilter,
      neutral: ALL,
      options: [{ value: ALL, label: 'Todos' }, ...assignees],
      onChange: setAssigneeFilter,
    },
  ];

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <PageToolbar>
          <ToolbarSearch
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar tareas…"
            aria-label="Buscar tareas del tablero"
          />
          <FilterMenu filters={filters} />
          <FilterChips filters={filters} />
          <Button
            size="sm"
            className="ml-auto h-control-lg gap-1.5 whitespace-nowrap sm:h-control"
            onClick={() => setComposerOpen(true)}
          >
            <Plus className="size-4" />
            Nueva tarea
          </Button>
        </PageToolbar>

        <ProjectBoard
          tasks={filtered}
          projects={projects}
          only={project}
          selectedId={panel.selected?.id}
          onOpen={panel.open}
          onMove={(id, status, index, projectId) => void handleMove(id, status, index, projectId)}
          onUpdate={(target, patch) => void panel.update(target.id, patch)}
          onDelete={(target) => void panel.remove(target.id)}
        />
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
