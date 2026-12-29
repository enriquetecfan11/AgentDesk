import { TaskWorkspace } from '@/components/tasks/task-workspace';
import { OPEN_TASK_STATUSES } from '@/lib/constants';
import { formatDateOnly, todayIso } from '@/lib/dates';
import { listLabels } from '@/lib/domain/labels';
import { listProjects } from '@/lib/domain/projects';
import { listTasks } from '@/lib/domain/tasks';

export const dynamic = 'force-dynamic';

/**
 * Hoy: what is due today, plus anything that slipped past its date.
 *
 * Overdue work is shown here rather than hidden, because a task that keeps
 * being postponed is exactly the one that needs to be seen.
 */
export default async function TodayPage() {
  const today = todayIso();

  const [tasks, done, projects, labels] = await Promise.all([
    listTasks({
      dueOnOrBefore: today,
      statuses: OPEN_TASK_STATUSES,
      orderBy: 'dueDate',
    }),
    // The default page is cut by due date, which would drop the recent ones.
    listTasks({ dueOnOrBefore: today, statuses: ['done'], limit: 10_000 }),
    listProjects(),
    listLabels(),
  ]);

  const doneToday = done.filter(
    (task) => task.completedAt !== null && formatDateOnly(new Date(task.completedAt)) === today,
  );

  return (
    <TaskWorkspace
      title="Hoy"
      initialTasks={[...tasks, ...doneToday]}
      projects={projects}
      labels={labels}
      grouping="today"
      emptyTitle="Nada para hoy"
      emptyDescription="Las tareas con fecha de hoy o anterior aparecen aquí, junto con las que se han quedado atrás."
    />
  );
}
