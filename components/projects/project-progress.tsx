import type { ProjectDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

/** Done over total tasks, as the project record already counts them. */
export function ProjectProgress({
  project,
  className,
}: {
  project: ProjectDTO;
  className?: string;
}) {
  const pct =
    project.taskTotal > 0 ? Math.round((project.taskDone / project.taskTotal) * 100) : 0;

  return (
    <span className={cn('flex items-center gap-2 text-[11px] text-muted-foreground', className)}>
      <span
        className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Progreso de ${project.name}`}
      >
        <span className="block h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
      </span>
      <span className="shrink-0 tabular-nums">
        {project.taskDone}/{project.taskTotal}
        <span className="sr-only"> tareas</span>
      </span>
    </span>
  );
}
