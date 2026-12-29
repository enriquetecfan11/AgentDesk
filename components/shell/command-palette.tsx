'use client';

import {
  Activity,
  Bot,
  CalendarCheck,
  CalendarDays,
  FolderKanban,
  House,
  Inbox,
  Keyboard,
  ListChecks,
  LogOut,
  Monitor,
  Moon,
  NotebookPen,
  PlayCircle,
  Plus,
  Settings,
  ShieldCheck,
  SquareKanban,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';

import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@/components/ui/command';
import { api } from '@/lib/api-client';
import type { ProjectDTO, TaskDTO } from '@/lib/types';

export const NAVIGATION: { href: string; label: string; icon: LucideIcon; keys?: string }[] = [
  { href: '/', label: 'Inicio', icon: House, keys: 'G O' },
  { href: '/inbox', label: 'Inbox', icon: Inbox, keys: 'G I' },
  { href: '/today', label: 'Hoy', icon: CalendarCheck, keys: 'G H' },
  { href: '/upcoming', label: 'Próximas', icon: CalendarDays, keys: 'G U' },
  { href: '/tasks', label: 'Tareas', icon: ListChecks, keys: 'G T' },
  { href: '/board', label: 'Tablero', icon: SquareKanban },
  { href: '/projects', label: 'Proyectos', icon: FolderKanban, keys: 'G P' },
  { href: '/notes', label: 'Notas', icon: NotebookPen, keys: 'G N' },
  { href: '/approvals', label: 'Aprobaciones', icon: ShieldCheck, keys: 'G V' },
  { href: '/activity', label: 'Actividad', icon: Activity, keys: 'G A' },
  { href: '/agents', label: 'Agentes', icon: Bot, keys: 'G B' },
  { href: '/runs', label: 'Runs', icon: PlayCircle, keys: 'G R' },
  { href: '/settings', label: 'Ajustes', icon: Settings, keys: 'G S' },
];

/**
 * Cmd/Ctrl+K.
 *
 * Searches tasks and projects and runs shell actions. Writing a new task is the
 * capture dialog's job.
 */
export function CommandPalette({
  open,
  onOpenChange,
  onShowShortcuts,
  onSignOut,
  onStartCapture,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onShowShortcuts: () => void;
  onSignOut: () => void;
  /** Closes the palette and opens quick capture. */
  onStartCapture: () => void;
}) {
  const router = useRouter();
  const { setTheme } = useTheme();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<{ tasks: TaskDTO[]; projects: ProjectDTO[] }>({
    tasks: [],
    projects: [],
  });

  useEffect(() => {
    if (!open) {
      setQuery('');
      setResults({ tasks: [], projects: [] });
    }
  }, [open]);

  // Server-side search, debounced. Two characters minimum, same as the API.
  useEffect(() => {
    const value = query.trim();
    if (value.length < 2) {
      setResults({ tasks: [], projects: [] });
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const data = await api.get<{ tasks: TaskDTO[]; projects: ProjectDTO[] }>(
          `/api/search?q=${encodeURIComponent(value)}`,
        );
        if (!cancelled) setResults(data);
      } catch {
        // A failed search must not break the palette.
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  function go(href: string) {
    onOpenChange(false);
    router.push(href);
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder="Buscar una tarea, un proyecto o ejecutar una acción…"
      />

      <CommandList>
        <CommandEmpty>Sin resultados.</CommandEmpty>

        {results.tasks.length > 0 && (
          <CommandGroup heading="Tareas">
            {results.tasks.map((task) => (
              <CommandItem
                key={task.id}
                // The server already filtered: the query is part of the
                // value so cmdk's own filter does not discard the row.
                value={`${query} ${task.title} ${task.id}`}
                onSelect={() => go(`/tasks?tarea=${task.id}`)}
              >
                <ListChecks className="mr-2 size-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{task.title}</span>
                {task.project && (
                  <CommandShortcut>{task.project.name}</CommandShortcut>
                )}
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {results.projects.length > 0 && (
          <CommandGroup heading="Proyectos">
            {results.projects.map((project) => (
              <CommandItem
                key={project.id}
                value={`${query} ${project.name} ${project.id}`}
                onSelect={() => go(`/projects/${project.id}`)}
              >
                <FolderKanban className="mr-2 size-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{project.name}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        <CommandGroup heading="Ir a">
          {NAVIGATION.map((item) => (
            <CommandItem
              key={item.href}
              value={`ir ${item.label}`}
              onSelect={() => go(item.href)}
            >
              <item.icon className="mr-2 size-4" />
              {item.label}
              {item.keys && <CommandShortcut>{item.keys}</CommandShortcut>}
            </CommandItem>
          ))}
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Acciones">
          <CommandItem value="nueva tarea capturar" onSelect={onStartCapture}>
            <Plus className="mr-2 size-4" />
            Nueva tarea
            <CommandShortcut>C</CommandShortcut>
          </CommandItem>

          <CommandItem
            value="tema claro"
            onSelect={() => {
              setTheme('light');
              onOpenChange(false);
            }}
          >
            <Sun className="mr-2 size-4" />
            Tema claro
          </CommandItem>

          <CommandItem
            value="tema oscuro"
            onSelect={() => {
              setTheme('dark');
              onOpenChange(false);
            }}
          >
            <Moon className="mr-2 size-4" />
            Tema oscuro
          </CommandItem>

          <CommandItem
            value="tema sistema"
            onSelect={() => {
              setTheme('system');
              onOpenChange(false);
            }}
          >
            <Monitor className="mr-2 size-4" />
            Tema del sistema
          </CommandItem>

          <CommandItem
            value="atajos de teclado"
            onSelect={() => {
              onOpenChange(false);
              onShowShortcuts();
            }}
          >
            <Keyboard className="mr-2 size-4" />
            Atajos de teclado
            <CommandShortcut>?</CommandShortcut>
          </CommandItem>

          <CommandItem value="cerrar sesión salir" onSelect={onSignOut}>
            <LogOut className="mr-2 size-4" />
            Cerrar sesión
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
