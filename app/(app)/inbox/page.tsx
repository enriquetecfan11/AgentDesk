import { TaskWorkspace } from '@/components/tasks/task-workspace';
import { listLabels } from '@/lib/domain/labels';
import { listProjects } from '@/lib/domain/projects';
import { listTasks } from '@/lib/domain/tasks';

export const dynamic = 'force-dynamic';

/**
 * Inbox: everything captured that has no project and no date yet.
 *
 * The job here is triage: give each task a date or a project, from its row or
 * from the side panel, and it leaves the list.
 */
export default async function InboxPage() {
  const [tasks, projects, labels] = await Promise.all([
    listTasks({ inboxOnly: true, orderBy: 'created' }),
    listProjects(),
    listLabels(),
  ]);

  return (
    <TaskWorkspace
      title="Inbox"
      initialTasks={tasks}
      projects={projects}
      labels={labels}
      grouping="status"
      emptyTitle="El Inbox está vacío"
      emptyDescription="Todo lo que captures sin proyecto y sin fecha aterriza aquí. Añádele un proyecto o una fecha y saldrá de esta lista."
    />
  );
}
