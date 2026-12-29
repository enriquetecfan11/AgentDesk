'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { Panel, useWideScreen } from '@/components/notes/panel';
import { TaskDetailSheet } from '@/components/tasks/task-detail-sheet';
import type { TaskPatch } from '@/components/tasks/use-tasks';
import { api } from '@/lib/api-client';
import type { LabelDTO, ProjectDTO, TaskDTO } from '@/lib/types';

/**
 * The open task of a screen: selection, labels and the detail itself, docked
 * beside the content on wide screens and as a modal below that.
 *
 * `detail` goes as the last child of a `flex` row.
 */
export function useTaskDetail({
  tasks,
  projects,
  labels: initialLabels,
  update,
  remove,
}: {
  tasks: TaskDTO[];
  projects: ProjectDTO[];
  labels: LabelDTO[];
  update: (id: string, patch: TaskPatch, options?: { silent?: boolean }) => Promise<TaskDTO | null>;
  remove: (id: string) => Promise<boolean>;
}) {
  const router = useRouter();
  const wide = useWideScreen();

  const [labels, setLabels] = useState(initialLabels);
  const [selected, setSelected] = useState<TaskDTO | null>(null);
  /** Counts openings, so a folded panel unfolds even for the same task. */
  const [opened, setOpened] = useState(0);

  useEffect(() => {
    setLabels(initialLabels);
  }, [initialLabels]);

  // The panel shows the latest version of the task. Once it has left this list
  // (triaged out, or a subtask), the last copy stays, so it does not vanish
  // mid-edit.
  useEffect(() => {
    setSelected((current) =>
      current ? (tasks.find((task) => task.id === current.id) ?? current) : null,
    );
  }, [tasks]);

  function open(task: TaskDTO) {
    setSelected(task);
    setOpened((count) => count + 1);
  }

  async function handleUpdate(id: string, patch: TaskPatch, options?: { silent?: boolean }) {
    const updated = await update(id, patch, options);
    if (updated) setSelected((current) => (current?.id === id ? updated : current));
    return updated;
  }

  async function handleDelete(id: string) {
    const ok = await remove(id);
    if (ok) setSelected((current) => (current?.id === id ? null : current));
    return ok;
  }

  async function createLabel(name: string): Promise<LabelDTO | null> {
    try {
      const { label } = await api.post<{ label: LabelDTO }>('/api/labels', { name });
      setLabels((previous) =>
        previous.some((item) => item.id === label.id) ? previous : [...previous, label],
      );
      router.refresh();
      return label;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo crear la etiqueta');
      return null;
    }
  }

  const sheet = {
    task: selected,
    projects,
    labels,
    onClose: () => setSelected(null),
    onUpdate: handleUpdate,
    onDelete: handleDelete,
    onCreateLabel: createLabel,
    onOpenTask: open,
    onChanged: () => router.refresh(),
  };

  const detail = !wide ? (
    <TaskDetailSheet {...sheet} />
  ) : (
    selected && (
      <Panel
        id="task-detail"
        label="detalle de la tarea"
        side="right"
        initialWidth={380}
        min={320}
        max={520}
        reveal={`${selected.id}:${opened}`}
        open={false}
        onOpenChange={() => undefined}
      >
        {/* Keyed by task, so a draft can never be saved onto another one. */}
        <TaskDetailSheet key={selected.id} docked {...sheet} />
      </Panel>
    )
  );

  return {
    selected,
    open,
    update: handleUpdate,
    remove: handleDelete,
    labels,
    createLabel,
    detail,
  };
}
