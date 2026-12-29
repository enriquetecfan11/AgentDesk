import { TaskWorkspace } from '@/components/tasks/task-workspace';
import { OPEN_TASK_STATUSES } from '@/lib/constants';
import { todayIso } from '@/lib/dates';
import { listLabels } from '@/lib/domain/labels';
import { listProjects } from '@/lib/domain/projects';
import { listTasks } from '@/lib/domain/tasks';

export const dynamic = 'force-dynamic';

/**
 * Próximas: a compact month grid and the dated list; picking a day narrows it.
 *
 * Overdue tasks live in Hoy, not here, so this view answers exactly one
 * question: what is coming.
 */
export default async function UpcomingPage() {
  const today = todayIso();

  const [tasks, projects, labels] = await Promise.all([
    listTasks({
      dueOnOrAfter: today,
      statuses: OPEN_TASK_STATUSES,
      orderBy: 'dueDate',
    }),
    listProjects(),
    listLabels(),
  ]);

  return (
    <TaskWorkspace
      title="Próximas"
      initialTasks={tasks}
      projects={projects}
      labels={labels}
      grouping="date"
      withCalendar
      emptyTitle="No hay nada programado"
      emptyDescription="Las tareas con fecha a partir de hoy aparecen aquí, ordenadas por día."
    />
  );
}
