'use client';

import { addDays, nextMonday } from 'date-fns';
import { Flag, FolderKanban, MoreHorizontal, PanelRightOpen, Trash2 } from 'lucide-react';

import { PriorityIcon, StatusIcon } from '@/components/tasks/task-icons';
import type { TaskPatch } from '@/components/tasks/use-tasks';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_META,
  TASK_STATUSES,
  TASK_STATUS_META,
  type TaskPriorityValue,
  type TaskStatusValue,
} from '@/lib/constants';
import { formatDateOnly, todayIso } from '@/lib/dates';
import type { ProjectDTO, TaskDTO } from '@/lib/types';

const NONE = '__none__';

export type QuickAction = 'today' | 'tomorrow' | 'project' | 'priority';

export type TaskRowActions = {
  projects: ProjectDTO[];
  onUpdate: (task: TaskDTO, patch: TaskPatch) => void;
  onDelete: (task: TaskDTO) => void;
};

const tomorrowIso = () => formatDateOnly(addDays(new Date(), 1));

/**
 * What can be done to a task without opening it: the shortcuts the screen asks
 * for, spelled out on wide rows, and everything in the «⋯» menu.
 */
export function TaskRowActionBar({
  task,
  quick = [],
  actions,
  onOpen,
}: {
  task: TaskDTO;
  quick?: QuickAction[];
  actions: TaskRowActions;
  onOpen: (task: TaskDTO) => void;
}) {
  const patch = (value: TaskPatch) => actions.onUpdate(task, value);
  const setDate = (dueDate: string | null) =>
    patch(dueDate ? { dueDate } : { dueDate: null, dueTime: null });

  const projectItems = (
    <DropdownMenuRadioGroup
      value={task.projectId ?? NONE}
      onValueChange={(value) => patch({ projectId: value === NONE ? null : value })}
    >
      <DropdownMenuRadioItem value={NONE} className="text-xs">
        Sin proyecto
      </DropdownMenuRadioItem>
      {actions.projects.map((project) => (
        <DropdownMenuRadioItem key={project.id} value={project.id} className="text-xs">
          {project.name}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );

  const priorityItems = (
    <DropdownMenuRadioGroup
      value={task.priority}
      onValueChange={(value) => patch({ priority: value as TaskPriorityValue })}
    >
      {TASK_PRIORITIES.map((priority) => (
        <DropdownMenuRadioItem key={priority} value={priority} className="gap-2 text-xs">
          <PriorityIcon priority={priority} />
          {TASK_PRIORITY_META[priority].label}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );

  return (
    <div className="flex shrink-0 items-center gap-0.5 pr-1">
      {quick.length > 0 && (
        <div className="hidden items-center gap-0.5 sm:flex">
          {quick.includes('today') && (
            <QuickDate label="Hoy" task={task} onClick={() => setDate(todayIso())} />
          )}
          {quick.includes('tomorrow') && (
            <QuickDate label="Mañana" task={task} onClick={() => setDate(tomorrowIso())} />
          )}

          {quick.includes('project') && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-control-sm text-muted-foreground"
                  aria-label={`Mover "${task.title}" a un proyecto`}
                  title="Proyecto"
                >
                  <FolderKanban className="size-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-72 w-52 overflow-y-auto">
                {projectItems}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {quick.includes('priority') && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-control-sm text-muted-foreground"
                  aria-label={`Prioridad de "${task.title}"`}
                  title="Prioridad"
                >
                  <Flag className="size-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                {priorityItems}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      )}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="size-control text-muted-foreground"
            aria-label={`Acciones de "${task.title}"`}
          >
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem className="gap-2 text-xs" onSelect={() => onOpen(task)}>
            <PanelRightOpen className="size-3.5" />
            Abrir
          </DropdownMenuItem>
          <DropdownMenuSeparator />

          <DropdownMenuSub>
            <DropdownMenuSubTrigger className="text-xs">Estado</DropdownMenuSubTrigger>
            <DropdownMenuPortal>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup
                  value={task.status}
                  onValueChange={(value) => patch({ status: value as TaskStatusValue })}
                >
                  {TASK_STATUSES.map((status) => (
                    <DropdownMenuRadioItem key={status} value={status} className="gap-2 text-xs">
                      <StatusIcon status={status} />
                      {TASK_STATUS_META[status].label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>

          <DropdownMenuSub>
            <DropdownMenuSubTrigger className="text-xs">Prioridad</DropdownMenuSubTrigger>
            <DropdownMenuPortal>
              <DropdownMenuSubContent>{priorityItems}</DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>

          <DropdownMenuSub>
            <DropdownMenuSubTrigger className="text-xs">Fecha</DropdownMenuSubTrigger>
            <DropdownMenuPortal>
              <DropdownMenuSubContent>
                <DropdownMenuItem className="text-xs" onSelect={() => setDate(todayIso())}>
                  Hoy
                </DropdownMenuItem>
                <DropdownMenuItem className="text-xs" onSelect={() => setDate(tomorrowIso())}>
                  Mañana
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-xs"
                  onSelect={() => setDate(formatDateOnly(nextMonday(new Date())))}
                >
                  El lunes que viene
                </DropdownMenuItem>
                {task.dueDate && (
                  <DropdownMenuItem className="text-xs" onSelect={() => setDate(null)}>
                    Sin fecha
                  </DropdownMenuItem>
                )}
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>

          <DropdownMenuSub>
            <DropdownMenuSubTrigger className="text-xs">Proyecto</DropdownMenuSubTrigger>
            <DropdownMenuPortal>
              <DropdownMenuSubContent className="max-h-72 overflow-y-auto">
                {projectItems}
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>

          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="gap-2 text-xs text-destructive focus:text-destructive"
            onSelect={() => actions.onDelete(task)}
          >
            <Trash2 className="size-3.5" />
            Eliminar
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function QuickDate({
  label,
  task,
  onClick,
}: {
  label: string;
  task: TaskDTO;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-control-sm px-1.5 text-2xs text-muted-foreground"
      onClick={onClick}
      aria-label={`Poner "${task.title}" para ${label.toLowerCase()}`}
    >
      {label}
    </Button>
  );
}
