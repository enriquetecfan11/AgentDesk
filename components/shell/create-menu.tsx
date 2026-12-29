'use client';

import { Bot, FolderKanban, ListTodo, NotebookPen, Plus, Zap } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import { NewAgentDialog } from '@/components/agents/new-agent-dialog';
import { ProjectDialog, type ProjectFormValues } from '@/components/projects/project-dialog';
import { TaskComposer } from '@/components/tasks/task-composer';
import { useTasks } from '@/components/tasks/use-tasks';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { api } from '@/lib/api-client';
import { openCapture, requestNewNote } from '@/lib/events';
import type { AgentGroupDTO, LabelDTO, ProjectDTO } from '@/lib/types';

/** What the open form needs, fetched when it is asked for. */
type Form =
  | { kind: 'task'; projects: ProjectDTO[]; labels: LabelDTO[] }
  | { kind: 'project' }
  | { kind: 'agent'; groups: AgentGroupDTO[] };

/** The global «+ Crear»: a way into each of the existing creation forms. */
export function CreateMenu() {
  const router = useRouter();
  const pathname = usePathname();
  const [form, setForm] = useState<Form | null>(null);

  const close = (open: boolean) => !open && setForm(null);

  async function load(request: () => Promise<Form>) {
    try {
      setForm(await request());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo abrir el formulario');
    }
  }

  const newTask = () =>
    load(async () => {
      const [{ projects }, { labels }] = await Promise.all([
        api.get<{ projects: ProjectDTO[] }>('/api/projects'),
        api.get<{ labels: LabelDTO[] }>('/api/labels'),
      ]);
      return { kind: 'task', projects, labels };
    });

  const newAgent = () =>
    load(async () => {
      const { groups } = await api.get<{ groups: AgentGroupDTO[] }>('/api/agent-groups');
      return { kind: 'agent', groups };
    });

  function newNote() {
    // The notes screen owns note creation; from elsewhere, ask it on arrival.
    if (pathname === '/notes') requestNewNote();
    else router.push('/notes?nueva=1');
  }

  async function createProject(values: ProjectFormValues) {
    try {
      await api.post('/api/projects', values);
      toast.success('Proyecto creado');
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo crear el proyecto');
    }
  }

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            size="sm"
            className="h-control w-9 gap-1.5 bg-accent px-0 text-accent-foreground hover:bg-accent/90 xl:w-auto xl:px-3"
            aria-label="Crear"
            title="Crear"
          >
            <Plus className="size-4" />
            <span className="hidden text-xs xl:inline">Crear</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem className="gap-2" onSelect={openCapture}>
            <Zap className="size-4" />
            Captura rápida
            <DropdownMenuShortcut>C</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="gap-2" onSelect={() => void newTask()}>
            <ListTodo className="size-4" />
            Tarea
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2" onSelect={newNote}>
            <NotebookPen className="size-4" />
            Nota
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2" onSelect={() => setForm({ kind: 'project' })}>
            <FolderKanban className="size-4" />
            Proyecto
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2" onSelect={() => void newAgent()}>
            <Bot className="size-4" />
            Agente
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {form?.kind === 'task' && (
        <NewTask projects={form.projects} labels={form.labels} onOpenChange={close} />
      )}
      {form?.kind === 'project' && (
        <ProjectDialog open onOpenChange={close} onSubmit={createProject} />
      )}
      {form?.kind === 'agent' && (
        <NewAgentDialog
          open
          onOpenChange={close}
          groups={form.groups}
          onCreated={() => router.refresh()}
        />
      )}
    </>
  );
}

function NewTask({
  projects,
  labels: initialLabels,
  onOpenChange,
}: {
  projects: ProjectDTO[];
  labels: LabelDTO[];
  onOpenChange: (open: boolean) => void;
}) {
  const { create } = useTasks([]);
  const [labels, setLabels] = useState(initialLabels);

  async function createLabel(name: string) {
    try {
      const { label } = await api.post<{ label: LabelDTO }>('/api/labels', { name });
      setLabels((previous) =>
        previous.some((item) => item.id === label.id) ? previous : [...previous, label],
      );
      return label;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo crear la etiqueta');
      return null;
    }
  }

  return (
    <TaskComposer
      open
      onOpenChange={onOpenChange}
      projects={projects}
      labels={labels}
      onCreate={create}
      onCreateLabel={createLabel}
    />
  );
}
