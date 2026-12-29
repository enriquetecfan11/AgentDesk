'use client';

import { MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import { ProjectDialog, type ProjectFormValues } from '@/components/projects/project-dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { api } from '@/lib/api-client';
import type { ProjectDTO } from '@/lib/types';

/**
 * Editing and deleting a project, the same from the list and from its page.
 *
 * `onDelete` is told before the request, so the caller can hide the project at
 * once; what it returns undoes that if the request fails.
 */
export function useProjectActions({
  onSaved,
  onDelete,
}: {
  onSaved: (project: ProjectDTO) => void;
  onDelete: (project: ProjectDTO) => (() => void) | void;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<ProjectDTO | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ProjectDTO | null>(null);

  async function save(values: ProjectFormValues) {
    if (!editing) return null;
    try {
      const { project } = await api.patch<{ project: ProjectDTO }>(
        `/api/projects/${editing.id}`,
        values,
      );
      onSaved(project);
      toast.success('Proyecto actualizado');
      router.refresh();
      return project;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar el proyecto');
      return null;
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);

    const undo = onDelete(target);

    try {
      await api.del(`/api/projects/${target.id}`);
      toast.success(`Proyecto «${target.name}» eliminado`);
      router.refresh();
    } catch (error) {
      undo?.();
      toast.error(error instanceof Error ? error.message : 'No se pudo eliminar');
    }
  }

  const dialogs = (
    <>
      <ProjectDialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        project={editing}
        onSubmit={save}
      />

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar «{pendingDelete?.name}»?</AlertDialogTitle>
            <AlertDialogDescription>
              Las tareas del proyecto no se borran: se quedan sin proyecto. Esta acción no se puede
              deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );

  return { edit: setEditing, remove: setPendingDelete, dialogs };
}

export function ProjectMenu({
  project,
  onEdit,
  onDelete,
}: {
  project: ProjectDTO;
  onEdit: (project: ProjectDTO) => void;
  onDelete: (project: ProjectDTO) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-control shrink-0 text-muted-foreground"
          aria-label={`Acciones de ${project.name}`}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem className="gap-2 text-xs" onSelect={() => onEdit(project)}>
          <Pencil className="size-3.5" />
          Editar
        </DropdownMenuItem>
        <DropdownMenuItem
          className="gap-2 text-xs text-destructive focus:text-destructive"
          onSelect={() => onDelete(project)}
        >
          <Trash2 className="size-3.5" />
          Eliminar
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
