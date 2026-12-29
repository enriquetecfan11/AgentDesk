'use client';

import { CalendarDays, ListTree, Repeat, Trash2 } from 'lucide-react';

import { PriorityIcon, StatusIcon } from '@/components/tasks/task-icons';
import {
  TaskRowActionBar,
  type QuickAction,
  type TaskRowActions,
} from '@/components/tasks/task-row-actions';
import { Button } from '@/components/ui/button';
import { TASK_STATUS_META } from '@/lib/constants';
import { formatDueLabel, isOverdue } from '@/lib/dates';
import { describeRecurrence, parseRecurrence } from '@/lib/recurrence';
import type { TaskDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

/** Small "repeats" marker, with the rule spelled out on hover. */
function RecurrenceBadge({ rule }: { rule: string }) {
  const parsed = parseRecurrence(rule);

  return (
    <span
      className="hidden shrink-0 items-center text-muted-foreground sm:inline-flex"
      title={parsed ? `Se repite: ${describeRecurrence(parsed)}` : 'Se repite'}
    >
      <Repeat className="size-3.5" />
      <span className="sr-only">Se repite</span>
    </span>
  );
}

export function TaskRow({
  task,
  onOpen,
  onToggleDone,
  onDelete,
  showProject = true,
  selected = false,
  actions,
  quick,
}: {
  task: TaskDTO;
  onOpen: (task: TaskDTO) => void;
  onToggleDone: (task: TaskDTO) => void;
  onDelete?: (task: TaskDTO) => void;
  showProject?: boolean;
  selected?: boolean;
  /** Replaces the delete button with the quick actions and the «⋯» menu. */
  actions?: TaskRowActions;
  quick?: QuickAction[];
}) {
  const overdue = isOverdue(task.dueDate, task.status);
  const done = task.status === 'done';

  return (
    <div
      className={cn(
        'group flex items-stretch border-b border-border/70 last:border-b-0 hover:bg-muted/40',
        selected && 'bg-muted/60',
      )}
    >
      <button
        type="button"
        onClick={() => onToggleDone(task)}
        className={cn(
          'grid min-h-10 w-10 shrink-0 place-items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          TASK_STATUS_META[task.status].text,
        )}
        aria-label={done ? `Marcar "${task.title}" como pendiente` : `Completar "${task.title}"`}
        title={done ? 'Marcar como pendiente' : 'Completar'}
      >
        <StatusIcon status={task.status} />
      </button>

      <button
        type="button"
        onClick={() => onOpen(task)}
        aria-current={selected || undefined}
        className="flex min-h-10 min-w-0 flex-1 items-center gap-2 py-1 pr-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {task.priority === 'none' ? (
          <span className="w-4 shrink-0" aria-hidden />
        ) : (
          <PriorityIcon priority={task.priority} className="shrink-0" />
        )}

        <span
          className={cn(
            'truncate text-sm',
            done && 'text-muted-foreground line-through',
            task.status === 'cancelled' && 'text-muted-foreground line-through',
          )}
        >
          {task.title}
        </span>

        {task.subtaskTotal > 0 && (
          <span className="hidden shrink-0 items-center gap-1 text-xs text-muted-foreground sm:inline-flex">
            <ListTree className="size-3.5" />
            {task.subtaskDone}/{task.subtaskTotal}
          </span>
        )}

        {task.recurrence && <RecurrenceBadge rule={task.recurrence} />}

        {task.assigneeType && (
          <span
            className="hidden shrink-0 rounded-full border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground sm:inline-flex"
            title={`Responsable: ${task.assigneeName ?? (task.assigneeType === 'human' ? 'Yo' : 'Agente')}`}
          >
            {task.assigneeName ?? (task.assigneeType === 'human' ? 'Yo' : 'Agente')}
          </span>
        )}

        <span className="ml-auto flex shrink-0 items-center gap-2 pl-2">
          {task.labels.length > 0 && (
            <span
              className="hidden items-center gap-1 text-[11px] text-muted-foreground sm:inline-flex"
              title={task.labels.map((label) => label.name).join(', ')}
            >
              {task.labels.slice(0, 3).map((label) => (
                <span
                  key={label.id}
                  className="size-1.5 rounded-full"
                  style={{ background: label.color ?? 'hsl(var(--muted-foreground))' }}
                  aria-hidden
                />
              ))}
              <span className="max-w-24 truncate">{task.labels[0].name}</span>
              {task.labels.length > 1 && <span>+{task.labels.length - 1}</span>}
              <span className="sr-only">
                {task.labels
                  .slice(1)
                  .map((label) => label.name)
                  .join(', ')}
              </span>
            </span>
          )}

          {showProject && task.project && (
            <span className="hidden items-center gap-1.5 text-xs text-muted-foreground md:inline-flex">
              <span
                className="size-2 rounded-[3px]"
                style={{ background: task.project.color ?? 'hsl(var(--muted-foreground))' }}
              />
              {task.project.name}
            </span>
          )}

          {task.dueDate && (
            <span
              className={cn(
                'inline-flex items-center gap-1 text-xs',
                overdue ? 'font-medium text-destructive' : 'text-muted-foreground',
              )}
            >
              <CalendarDays className="size-3.5" />
              {formatDueLabel(task.dueDate, task.dueTime)}
            </span>
          )}
        </span>
      </button>

      {actions ? (
        <TaskRowActionBar task={task} quick={quick} actions={actions} onOpen={onOpen} />
      ) : onDelete && (
        <div className="flex w-9 shrink-0 items-center justify-center opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 max-sm:opacity-100">
          <Button
            variant="ghost"
            size="icon"
            className="size-8 text-muted-foreground hover:text-destructive"
            onClick={() => onDelete(task)}
            aria-label={`Eliminar "${task.title}"`}
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      )}
    </div>
  );
}
