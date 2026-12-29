'use client';

import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { ProjectMenu, useProjectActions } from '@/components/projects/project-actions';
import { ProjectDialog, type ProjectFormValues } from '@/components/projects/project-dialog';
import { ProjectProgress } from '@/components/projects/project-progress';
import { Segmented } from '@/components/shared/segmented';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import { PROJECT_STATUS_META } from '@/lib/constants';
import { formatDueLabel } from '@/lib/dates';
import type { ProjectDTO } from '@/lib/types';

const ALL = 'all';

export function ProjectsView({ initialProjects }: { initialProjects: ProjectDTO[] }) {
  const router = useRouter();
  const [projects, setProjects] = useState(initialProjects);
  const [status, setStatus] = useState<string>(ALL);
  const [composerOpen, setComposerOpen] = useState(false);

  useEffect(() => {
    setProjects(initialProjects);
  }, [initialProjects]);

  const actions = useProjectActions({
    onSaved: (project) =>
      setProjects((previous) =>
        previous.map((item) => (item.id === project.id ? project : item)),
      ),
    onDelete: (target) => {
      const snapshot = projects;
      setProjects((previous) => previous.filter((item) => item.id !== target.id));
      return () => setProjects(snapshot);
    },
  });

  async function createProject(values: ProjectFormValues) {
    try {
      const { project } = await api.post<{ project: ProjectDTO }>('/api/projects', values);
      setProjects((previous) => [...previous, project]);
      toast.success('Proyecto creado');
      router.refresh();
      return project;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo crear el proyecto');
      return null;
    }
  }

  // Only the states some project is in; the list never loads archived ones.
  const statusOptions = [
    { value: ALL, label: 'Todos', count: projects.length },
    ...Object.entries(PROJECT_STATUS_META)
      .map(([value, meta]) => ({
        value,
        label: meta.label,
        count: projects.filter((project) => project.status === value).length,
      }))
      .filter((option) => option.count > 0),
  ];
  // A state that emptied out falls back to everything.
  const current = statusOptions.some((option) => option.value === status) ? status : ALL;
  const visible = projects.filter((project) => current === ALL || project.status === current);

  return (
    <div className="mx-auto w-full max-w-4xl px-3 py-4">
      <header className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="min-w-0 flex-1 text-base font-semibold tracking-tight">Proyectos</h1>
        {statusOptions.length > 2 && (
          <Segmented
            label="Filtrar por estado"
            value={current}
            options={statusOptions}
            onChange={setStatus}
          />
        )}
        <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={() => setComposerOpen(true)}>
          <Plus className="size-3.5" />
          Nuevo proyecto
        </Button>
      </header>

      {projects.length === 0 ? (
        <div className="grid place-items-center px-6 py-24 text-center">
          <p className="text-sm font-medium">Crea tu primer proyecto</p>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            Un proyecto agrupa tareas, notas e hitos bajo un mismo objetivo. Las tareas sin proyecto
            viven sueltas y aparecen en el Inbox.
          </p>
        </div>
      ) : (
        <ul className="border-y border-border">
          {visible.map((project) => (
            <li
              key={project.id}
              className="flex items-center gap-1 border-b border-border/70 pr-1 last:border-b-0 hover:bg-muted/40"
            >
              <Link
                href={`/projects/${project.id}`}
                className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-3 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <span
                  className="size-2.5 shrink-0 rounded-[4px]"
                  style={{ background: project.color ?? 'hsl(var(--muted-foreground))' }}
                />
                {project.identifier && (
                  <span className="hidden w-14 shrink-0 font-mono text-[11px] text-muted-foreground sm:block">
                    {project.identifier}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{project.name}</span>
                  {project.description && (
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {project.description}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-[11px] text-muted-foreground">
                  {PROJECT_STATUS_META[project.status].label}
                </span>
                {project.targetDate && (
                  <span className="hidden shrink-0 text-[11px] text-muted-foreground md:block">
                    {formatDueLabel(project.targetDate)}
                  </span>
                )}
                <ProjectProgress project={project} className="w-20 shrink-0 sm:w-32" />
              </Link>
              <ProjectMenu project={project} onEdit={actions.edit} onDelete={actions.remove} />
            </li>
          ))}
        </ul>
      )}

      <ProjectDialog
        open={composerOpen}
        onOpenChange={setComposerOpen}
        onSubmit={createProject}
      />
      {actions.dialogs}
    </div>
  );
}
