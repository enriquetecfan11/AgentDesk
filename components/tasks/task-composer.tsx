'use client';

import { useState } from 'react';

import {
  DueDateField,
  LabelPicker,
  PrioritySelect,
  ProjectSelect,
  StatusSelect,
} from '@/components/tasks/task-fields';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { TaskPriorityValue, TaskStatusValue } from '@/lib/constants';
import type { LabelDTO, ProjectDTO } from '@/lib/types';
import type { TaskCreatePayload } from '@/components/tasks/use-tasks';

const EMPTY = {
  title: '',
  description: '',
  status: 'todo' as TaskStatusValue,
  priority: 'none' as TaskPriorityValue,
  projectId: null as string | null,
  dueDate: null as string | null,
  dueTime: null as string | null,
  labelIds: [] as string[],
};

export function TaskComposer({
  open,
  onOpenChange,
  projects,
  labels,
  defaultStatus = 'todo',
  defaultProjectId = null,
  onCreate,
  onCreateLabel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projects: ProjectDTO[];
  labels: LabelDTO[];
  defaultStatus?: TaskStatusValue;
  defaultProjectId?: string | null;
  onCreate: (payload: TaskCreatePayload) => Promise<unknown>;
  onCreateLabel: (name: string) => Promise<LabelDTO | null>;
}) {
  const [draft, setDraft] = useState({ ...EMPTY, status: defaultStatus, projectId: defaultProjectId });
  const [pending, setPending] = useState(false);

  function reset() {
    setDraft({ ...EMPTY, status: defaultStatus, projectId: defaultProjectId });
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const title = draft.title.trim();
    if (!title) return;

    setPending(true);
    await onCreate({
      title,
      description: draft.description.trim() || null,
      status: draft.status,
      priority: draft.priority,
      projectId: draft.projectId,
      dueDate: draft.dueDate,
      dueTime: draft.dueTime,
      labelIds: draft.labelIds,
    });
    setPending(false);
    reset();
    onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-lg">
        <form onSubmit={submit} className="space-y-3">
          <DialogHeader>
            <DialogTitle className="text-sm">Nueva tarea</DialogTitle>
            <DialogDescription className="sr-only">
              Crea una tarea con título, proyecto, prioridad y fecha.
            </DialogDescription>
          </DialogHeader>

          <Input
            autoFocus
            value={draft.title}
            onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            placeholder="¿Qué hay que hacer?"
            maxLength={500}
            required
            aria-label="Título"
            className="h-control-xl border-0 px-0 text-base shadow-none focus-visible:ring-0"
          />

          <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
            <StatusSelect
              className="w-auto"
              value={draft.status}
              onChange={(value) => setDraft({ ...draft, status: value })}
            />
            <PrioritySelect
              className="w-auto"
              value={draft.priority}
              onChange={(value) => setDraft({ ...draft, priority: value })}
            />
            <ProjectSelect
              className="w-auto max-w-full"
              value={draft.projectId}
              projects={projects}
              onChange={(value) => setDraft({ ...draft, projectId: value })}
            />
            <LabelPicker
              labels={labels}
              selectedIds={draft.labelIds}
              onChange={(ids) => setDraft({ ...draft, labelIds: ids })}
              onCreate={onCreateLabel}
            />
            <DueDateField
              date={draft.dueDate}
              time={draft.dueTime}
              onChange={(next) => setDraft({ ...draft, ...next })}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending || draft.title.trim().length === 0}>
              {pending ? 'Creando…' : 'Crear tarea'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
