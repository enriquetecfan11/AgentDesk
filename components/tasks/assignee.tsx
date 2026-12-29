import { Bot, User } from 'lucide-react';

import type { TaskDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

/** Filter value for tasks nobody is responsible for. */
export const UNASSIGNED = '__none__';

export function assigneeKey(task: TaskDTO): string {
  return task.assigneeType ? `${task.assigneeType}:${task.assigneeId}` : UNASSIGNED;
}

function assigneeName(task: TaskDTO): string {
  return task.assigneeName ?? (task.assigneeType === 'human' ? 'Yo' : 'Agente');
}

/** «Sin responsable» plus everyone who holds one of these tasks. */
export function assigneeOptions(tasks: TaskDTO[]): { value: string; label: string }[] {
  const people = new Map<string, string>();
  for (const task of tasks) {
    if (task.assigneeType) people.set(assigneeKey(task), assigneeName(task));
  }
  return [
    { value: UNASSIGNED, label: 'Sin responsable' },
    ...[...people].map(([value, label]) => ({ value, label })),
  ];
}

/** Who is responsible: a person or an agent, told apart by the icon. */
export function Assignee({ task, className }: { task: TaskDTO; className?: string }) {
  if (!task.assigneeType) return null;

  const Icon = task.assigneeType === 'agent' ? Bot : User;
  const name = assigneeName(task);
  const kind = task.assigneeType === 'agent' ? 'agente' : 'persona';

  return (
    <span
      className={cn('inline-flex min-w-0 items-center gap-1', className)}
      title={`Responsable: ${name} (${kind})`}
    >
      <Icon className="size-3 shrink-0" aria-hidden />
      <span className="max-w-28 truncate">{name}</span>
      <span className="sr-only">({kind})</span>
    </span>
  );
}
