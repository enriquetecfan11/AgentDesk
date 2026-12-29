'use client';

import { Bot, CornerDownLeft, FileText, ListTodo, Loader2, type LucideIcon } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api-client';
import { parseCapture } from '@/lib/capture';
import { TASK_PRIORITY_META } from '@/lib/constants';
import { describeRecurrence, parseRecurrence } from '@/lib/recurrence';
import type { TaskDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

type Mode = 'task' | 'note' | 'delegation';

const INICIO = ['/', '/inbox', '/today', '/upcoming'];

const MODES: { id: Mode; label: string; icon: LucideIcon }[] = [
  { id: 'task', label: 'Tarea', icon: ListTodo },
  { id: 'note', label: 'Nota', icon: FileText },
  { id: 'delegation', label: 'Encargo a agente', icon: Bot },
];

/**
 * Quick capture from anywhere (`C`): one sentence, with what was understood
 * spelled out field by field before anything is created.
 */
export function CaptureDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-4 max-w-lg translate-y-0 gap-3 p-4 data-[state=closed]:slide-out-to-top-0 data-[state=open]:slide-in-from-top-0 sm:top-[12vh]">
        <DialogHeader>
          <DialogTitle className="text-left text-sm">Captura rápida</DialogTitle>
          <DialogDescription className="sr-only">
            Escribe una tarea en lenguaje natural y pulsa Intro.
          </DialogDescription>
        </DialogHeader>
        {/* Unmounted with the dialog, so every opening starts empty. */}
        <CaptureForm onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function CaptureForm({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const [value, setValue] = useState('');
  const [mode, setMode] = useState<Mode>('task');
  const [busy, setBusy] = useState(false);

  const capture = parseCapture(value);
  const text = value.trim();
  const rule = parseRecurrence(capture.recurrence);

  const fields: [string, string | null][] = [
    ['Fecha', capture.dueDate],
    ['Hora', capture.dueTime],
    ['Prioridad', capture.priority === 'none' ? null : TASK_PRIORITY_META[capture.priority].label],
    ['Proyecto', capture.projectQuery && `#${capture.projectQuery}`],
    ['Etiquetas', capture.labelQueries.map((label) => `@${label}`).join(' ') || null],
    ['Repetición', rule && describeRecurrence(rule)],
  ];

  async function submit() {
    if (mode !== 'task') {
      onDone();
      router.push(mode === 'note' ? '/notes' : '/agents');
      return;
    }
    if (!text || busy) return;

    setBusy(true);
    try {
      const result = await api.post<{ task: TaskDTO; notes: string[] }>('/api/capture', { text });

      for (const note of result.notes) toast.warning(note);
      // On the Inicio screens the person stays put; from elsewhere, go to Inbox.
      const stays = INICIO.includes(pathname);
      toast.success(`Capturado: ${result.task.title}`, {
        action:
          stays && pathname !== '/inbox'
            ? { label: 'Ver en Inbox', onClick: () => router.push('/inbox') }
            : undefined,
      });

      onDone();
      if (!stays) router.push('/inbox');
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo capturar la tarea');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-w-0 space-y-3">
      <div role="group" aria-label="Capturar como" className="flex gap-px rounded-md border border-border p-px">
        {MODES.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={mode === item.id}
            onClick={() => setMode(item.id)}
            className={cn(
              'flex h-8 flex-1 items-center justify-center gap-1.5 rounded-sm px-1 text-2xs transition-colors',
              mode === item.id ? 'bg-muted font-medium' : 'text-muted-foreground hover:bg-muted/60',
            )}
          >
            <item.icon className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{item.label}</span>
          </button>
        ))}
      </div>

      {mode === 'task' ? (
        <>
          <Textarea
            autoFocus
            rows={2}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              // Enter captures, Shift+Enter adds a line.
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void submit();
              }
            }}
            placeholder="llamar a Marina mañana 10:00 p1"
            aria-label="Tarea en lenguaje natural"
            className="min-h-16 resize-none text-sm"
          />

          {text ? (
            <dl
              aria-live="polite"
              className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-2 gap-y-1 rounded-md border border-border bg-muted/30 p-3 text-xs"
            >
              <dt className="text-muted-foreground">Título</dt>
              <dd className="break-words font-medium">{capture.title}</dd>
              {fields.map(
                ([label, detail]) =>
                  detail && (
                    <div key={label} className="contents">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="break-words">{detail}</dd>
                    </div>
                  ),
              )}
            </dl>
          ) : (
            <p className="text-2xs leading-relaxed text-muted-foreground">
              Se entienden fechas («mañana», «el viernes», «15/02»), horas («10:00»),{' '}
              <code className="font-mono">p1</code>–<code className="font-mono">p4</code>,{' '}
              <code className="font-mono">#proyecto</code>,{' '}
              <code className="font-mono">@etiqueta</code> y repeticiones («cada lunes»).
            </p>
          )}
        </>
      ) : (
        <p className="text-xs text-muted-foreground">
          {mode === 'note'
            ? 'Las notas se escriben en su pantalla.'
            : 'Los encargos se hacen desde el agente que los recibe.'}{' '}
          {text && 'El texto que has escrito no se traslada.'}
        </p>
      )}

      <div className="flex items-center justify-end gap-2">
        {mode === 'task' && (
          <span className="mr-auto hidden items-center gap-1 text-2xs text-muted-foreground sm:inline-flex">
            <CornerDownLeft className="size-3.5" />
            Intro para guardar · Mayús+Intro salta de línea
          </span>
        )}
        <Button
          size="sm"
          className="h-control gap-1.5 text-xs"
          disabled={busy || (mode === 'task' && !text)}
          onClick={() => void submit()}
        >
          {busy && <Loader2 className="size-3.5 animate-spin" />}
          {mode === 'task' ? 'Guardar tarea' : mode === 'note' ? 'Ir a Notas' : 'Ir a Agentes'}
        </Button>
      </div>
    </div>
  );
}
