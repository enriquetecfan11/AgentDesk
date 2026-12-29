'use client';

import { useState } from 'react';

import { BoardCard } from '@/components/board/board-card';
import { dropZoneAt } from '@/components/board/use-touch-drag';
import type { TaskPatch } from '@/components/tasks/use-tasks';
import { BOARD_STATUSES, TASK_STATUS_META } from '@/lib/constants';
import type { TaskStatusValue } from '@/lib/constants';
import type { ProjectDTO, TaskDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

function bySortOrder(a: TaskDTO, b: TaskDTO) {
  return a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt);
}

type DropTarget = { status: TaskStatusValue; index: number };

export function TaskBoard({
  tasks,
  projects,
  selectedId,
  onOpen,
  onMove,
  onUpdate,
  onDelete,
}: {
  tasks: TaskDTO[];
  projects: ProjectDTO[];
  selectedId?: string;
  onUpdate: (task: TaskDTO, patch: TaskPatch) => void;
  onDelete: (task: TaskDTO) => void;
  onOpen: (task: TaskDTO) => void;
  onMove: (id: string, status: TaskStatusValue, index: number) => void;
}) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);

  function resetDrag() {
    setDraggingId(null);
    setDropTarget(null);
  }

  function commitDrop() {
    if (draggingId && dropTarget) onMove(draggingId, dropTarget.status, dropTarget.index);
    resetDrag();
  }

  /** Touch has no hover, so it always drops at the end of the column. */
  function touchMove(x: number, y: number) {
    const status = dropZoneAt(x, y)?.dataset.dropStatus as TaskStatusValue | undefined;
    if (status) setDropTarget({ status, index: Number.MAX_SAFE_INTEGER });
  }

  function touchDrop(id: string, x: number, y: number) {
    const status = dropZoneAt(x, y)?.dataset.dropStatus as TaskStatusValue | undefined;
    if (status) onMove(id, status, Number.MAX_SAFE_INTEGER);
    resetDrag();
  }

  return (
    <div className="flex h-full gap-2 overflow-x-auto p-3">
      {BOARD_STATUSES.map((status) => {
        const columnTasks = tasks.filter((task) => task.status === status).sort(bySortOrder);
        // The dragged card stays mounted so a touch pointer keeps its capture;
        // only the drop math ignores it.
        const remaining = columnTasks.filter((task) => task.id !== draggingId);
        const meta = TASK_STATUS_META[status];

        return (
          <section
            key={status}
            data-drop-status={status}
            className={cn(
              'flex w-72 shrink-0 flex-col rounded-lg border',
              dropTarget?.status === status
                ? 'border-ring/60 bg-accent-muted/40'
                : 'border-transparent bg-muted/20',
            )}
            aria-label={meta.label}
            onDragOver={(event) => {
              event.preventDefault();
              setDropTarget({ status, index: remaining.length });
            }}
            onDrop={(event) => {
              event.preventDefault();
              commitDrop();
            }}
          >
            <header className="flex h-9 shrink-0 items-center gap-2 px-3">
              <span className={cn('size-2 rounded-full', meta.dot)} />
              <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {meta.label}
              </h2>
              <span className="ml-auto text-xs tabular-nums text-muted-foreground">
                {columnTasks.length}
              </span>
            </header>

            <div className="flex flex-1 flex-col gap-1.5 overflow-y-auto px-2 pb-2">
              {columnTasks.length === 0 && (
                <p className="px-1 py-6 text-center text-xs text-muted-foreground">
                  Sin tareas
                </p>
              )}

              {columnTasks.map((task) => {
                const position = remaining.findIndex((item) => item.id === task.id);

                return (
                  <BoardCard
                    key={task.id}
                    task={task}
                    projects={projects}
                    showProject
                    selected={task.id === selectedId}
                    dragging={draggingId === task.id}
                    showDropBefore={
                      dropTarget?.status === status &&
                      position !== -1 &&
                      dropTarget.index === position
                    }
                    onOpen={onOpen}
                    onMove={(target) => onMove(task.id, target, Number.MAX_SAFE_INTEGER)}
                    onUpdate={onUpdate}
                    onDelete={onDelete}
                    onDragStart={() => setDraggingId(task.id)}
                    onDragEnd={resetDrag}
                    onCardDragOver={() =>
                      setDropTarget({
                        status,
                        index: position === -1 ? remaining.length : position,
                      })
                    }
                    onDrop={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      commitDrop();
                    }}
                    onTouchStart={() => {
                      setDraggingId(task.id);
                      setDropTarget({ status, index: Number.MAX_SAFE_INTEGER });
                    }}
                    onTouchMove={touchMove}
                    onTouchDrop={(x, y) => touchDrop(task.id, x, y)}
                    onTouchCancel={resetDrag}
                  />
                );
              })}

              {dropTarget?.status === status && dropTarget.index >= remaining.length && (
                <div className="h-0.5 rounded-full bg-accent" />
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
