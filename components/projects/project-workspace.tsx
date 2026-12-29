'use client';

import { Check, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { toast } from 'sonner';

import { BoardView } from '@/components/board/board-view';
import { ProjectMenu, useProjectActions } from '@/components/projects/project-actions';
import { ProjectProgress } from '@/components/projects/project-progress';
import { TasksView } from '@/components/tasks/tasks-view';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { PROJECT_STATUS_META } from '@/lib/constants';
import { formatDueLabel } from '@/lib/dates';
import { PROJECT_TABS, type ProjectTab } from '@/lib/project-tabs';
import type { LabelDTO, Milestone, ProjectDTO, TaskDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

const TAB_LABELS: Record<ProjectTab, string> = {
  resumen: 'Resumen',
  tareas: 'Tareas',
  tablero: 'Tablero',
  notas: 'Notas',
  actividad: 'Actividad',
};

export function ProjectWorkspace({
  project: initialProject,
  initialTasks,
  projects,
  labels,
  initialTab,
  notes,
  activity,
}: {
  project: ProjectDTO;
  initialTasks: TaskDTO[];
  projects: ProjectDTO[];
  labels: LabelDTO[];
  initialTab: ProjectTab;
  notes: ReactNode;
  activity: ReactNode;
}) {
  const router = useRouter();
  const [project, setProject] = useState(initialProject);
  const [draftMilestone, setDraftMilestone] = useState('');
  const [tab, setTab] = useState<ProjectTab>(initialTab);

  useEffect(() => {
    setProject(initialProject);
  }, [initialProject]);

  const actions = useProjectActions({
    onSaved: setProject,
    onDelete: () => {
      router.push('/projects');
    },
  });

  async function saveMilestones(milestones: Milestone[]) {
    const snapshot = project;
    setProject({ ...project, milestones });

    try {
      const { project: updated } = await api.patch<{ project: ProjectDTO }>(
        `/api/projects/${project.id}`,
        { milestones },
      );
      setProject(updated);
      router.refresh();
    } catch (error) {
      setProject(snapshot);
      toast.error(error instanceof Error ? error.message : 'No se pudieron guardar los hitos');
    }
  }

  function addMilestone(event: React.FormEvent) {
    event.preventDefault();
    const title = draftMilestone.trim();
    if (!title) return;
    setDraftMilestone('');
    void saveMilestones([...project.milestones, { title, done: false, date: null }]);
  }

  function show(next: ProjectTab) {
    setTab(next);
    window.history.replaceState(null, '', `/projects/${project.id}?tab=${next}`);
  }

  function moveTab(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const index = PROJECT_TABS.indexOf(tab) + step + PROJECT_TABS.length;
    const next = PROJECT_TABS[index % PROJECT_TABS.length];
    show(next);
    event.currentTarget.querySelector<HTMLButtonElement>(`#project-tab-${next}`)?.focus();
  }

  // Only the open tab is mounted; every change in it is already saved.
  const content: Record<ProjectTab, () => ReactNode> = {
    resumen: () => (
      <Scroll>
        <p className={cn('break-words text-sm', !project.description && 'text-muted-foreground')}>
          {project.description ?? 'Sin descripción'}
        </p>

        <dl className="grid gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
          <div>
            <dt className="text-[11px] text-muted-foreground">Estado</dt>
            <dd>{PROJECT_STATUS_META[project.status].label}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-muted-foreground">Fecha objetivo</dt>
            <dd>{project.targetDate ? formatDueLabel(project.targetDate) : '—'}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-muted-foreground">Tareas completadas</dt>
            <dd>
              <ProjectProgress project={project} className="pt-1" />
            </dd>
          </div>
        </dl>

        <div className="space-y-1.5">
          <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Hitos
          </h3>

          <ul className="space-y-0.5">
            {project.milestones.map((milestone, index) => (
              <li key={`${milestone.title}-${index}`} className="group flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    saveMilestones(
                      project.milestones.map((item, position) =>
                        position === index ? { ...item, done: !item.done } : item,
                      ),
                    )
                  }
                  className="grid size-7 shrink-0 place-items-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={
                    milestone.done
                      ? `Marcar «${milestone.title}» como pendiente`
                      : `Completar «${milestone.title}»`
                  }
                >
                  {milestone.done ? (
                    <span className="grid size-4 place-items-center rounded-full bg-emerald-500 text-white">
                      <Check className="size-3" strokeWidth={3} />
                    </span>
                  ) : (
                    <span className="size-4 rounded-full border border-muted-foreground/50" />
                  )}
                </button>
                <span
                  className={cn(
                    'min-w-0 flex-1 truncate text-sm',
                    milestone.done && 'text-muted-foreground line-through',
                  )}
                >
                  {milestone.title}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 text-muted-foreground hover:text-destructive focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
                  onClick={() =>
                    saveMilestones(
                      project.milestones.filter((_, position) => position !== index),
                    )
                  }
                  aria-label={`Eliminar hito «${milestone.title}»`}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </li>
            ))}
          </ul>

          <form onSubmit={addMilestone} className="flex max-w-md items-center gap-2">
            <Plus className="size-4 shrink-0 text-muted-foreground" />
            <Input
              value={draftMilestone}
              onChange={(event) => setDraftMilestone(event.target.value)}
              placeholder="Añadir hito"
              className="h-8 border-0 px-0 text-sm shadow-none focus-visible:ring-0"
              aria-label="Nuevo hito"
            />
          </form>
        </div>
      </Scroll>
    ),
    tareas: () => (
      <TasksView
        initialTasks={initialTasks}
        projects={projects}
        initialLabels={labels}
        project={project}
      />
    ),
    tablero: () => (
      <BoardView
        initialTasks={initialTasks}
        projects={projects}
        initialLabels={labels}
        project={project}
      />
    ),
    notas: () => <Scroll>{notes}</Scroll>,
    actividad: () => <Scroll>{activity}</Scroll>,
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="shrink-0 px-3 pt-3">
        <nav className="text-[11px] text-muted-foreground" aria-label="Migas de pan">
          <Link
            href="/projects"
            className="rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Proyectos
          </Link>
        </nav>

        <div className="flex items-center gap-2">
          <span
            className="size-3 shrink-0 rounded-[4px]"
            style={{ background: project.color ?? 'hsl(var(--muted-foreground))' }}
          />
          <h1 className="min-w-0 truncate text-base font-semibold tracking-tight">{project.name}</h1>
          {project.identifier && (
            <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
              {project.identifier}
            </span>
          )}
          <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">
            {PROJECT_STATUS_META[project.status].label}
          </span>
          <span className="ml-auto">
            <ProjectMenu project={project} onEdit={actions.edit} onDelete={actions.remove} />
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Secciones del proyecto"
          onKeyDown={moveTab}
          className="flex gap-0.5 overflow-x-auto pb-1 pt-2"
        >
          {PROJECT_TABS.map((id) => (
            <button
              key={id}
              id={`project-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={tab === id}
              aria-controls="project-panel"
              tabIndex={tab === id ? 0 : -1}
              onClick={() => show(id)}
              className={cn(
                'h-9 shrink-0 rounded-md px-3 text-xs text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground sm:h-8',
                tab === id && 'bg-muted font-medium text-foreground',
              )}
            >
              {TAB_LABELS[id]}
            </button>
          ))}
        </div>
      </header>

      <div
        role="tabpanel"
        id="project-panel"
        aria-labelledby={`project-tab-${tab}`}
        className="min-h-0 flex-1 border-t border-border"
      >
        {content[tab]()}
      </div>

      {actions.dialogs}
    </div>
  );
}

/** A centred, scrolling column for the tabs that are read rather than worked. */
function Scroll({ children }: { children: ReactNode }) {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-3xl space-y-4 px-3 py-4">{children}</div>
    </div>
  );
}
