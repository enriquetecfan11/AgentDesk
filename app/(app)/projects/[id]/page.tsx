import { notFound } from 'next/navigation';

import { EmptyState } from '@/components/shared/states';
import { ProjectNotes } from '@/components/projects/project-notes';
import { ProjectWorkspace } from '@/components/projects/project-workspace';
import { ActivityFeed } from '@/components/shared/activity-feed';
import { requireUser } from '@/lib/auth/session';
import { listActivity } from '@/lib/domain/activity';
import { listLabels } from '@/lib/domain/labels';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { listNotes } from '@/lib/domain/notes';
import { getProject, listProjects } from '@/lib/domain/projects';
import { listTasks } from '@/lib/domain/tasks';
import { PROJECT_TABS } from '@/lib/project-tabs';

export const dynamic = 'force-dynamic';

/** How far back the workspace log is read to pick out this project's entries. */
const ACTIVITY_WINDOW = 500;

export default async function ProjectDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  await requireUser();
  const { id } = await params;
  const { tab } = await searchParams;

  const project = await getProject(id);
  if (!project) notFound();

  const [tasks, allTasks, projects, labels, notes, activity] = await Promise.all([
    listTasks({ projectId: id, rootOnly: true, orderBy: 'manual' }),
    listTasks({ projectId: id }),
    listProjects(),
    listLabels(),
    listNotes(HUMAN_VIEWER, { projectId: id }),
    listActivity(ACTIVITY_WINDOW),
  ]);

  // The lists show root tasks; the activity also covers their subtasks.
  const taskIds = new Set(allTasks.map((task) => task.id));
  const entries = activity.filter(
    (entry) =>
      (entry.entityType === 'project' && entry.entityId === id) ||
      (entry.entityType === 'task' && entry.entityId !== null && taskIds.has(entry.entityId)),
  );

  return (
    <ProjectWorkspace
      key={project.id}
      project={project}
      initialTasks={tasks}
      projects={projects}
      labels={labels}
      initialTab={PROJECT_TABS.find((candidate) => candidate === tab) ?? 'resumen'}
      notes={<ProjectNotes notes={notes} />}
      activity={
        <>
          <p className="text-[11px] text-muted-foreground">
            Cambios del proyecto y de sus tareas dentro de las últimas {ACTIVITY_WINDOW} entradas del
            workspace.
          </p>
          {entries.length === 0 ? (
            <EmptyState className="py-20" title="Sin actividad reciente" />
          ) : (
            <ActivityFeed entries={entries} />
          )}
        </>
      }
    />
  );
}
