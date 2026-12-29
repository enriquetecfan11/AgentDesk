'use client';

import {
  Check,
  ChevronRight,
  Columns2,
  Eye,
  Loader2,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Pencil,
  Star,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useDeferredValue, useEffect, useRef, useState, type ReactNode } from 'react';

import { ConfirmButton } from '@/components/notes/confirm-button';
import { AsideToggle, ExplorerButton } from '@/components/notes/knowledge-layout';
import { MarkdownView } from '@/components/notes/markdown-view';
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
import { Button, buttonVariants } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Textarea } from '@/components/ui/textarea';
import type { NoteDetailDTO, NoteRef } from '@/lib/types';
import { cn } from '@/lib/utils';

const AUTOSAVE_DELAY = 900;

type SaveState = 'idle' | 'saving' | 'saved' | 'error';
export type EditorMode = 'edit' | 'split' | 'preview';

/** The text a draft was started from. */
export type DraftBase = { title: string; contentMd: string; revision: number };
type Draft = { title: string; contentMd: string; base: DraftBase };

export const draftKey = (noteId: string) => `agentdesk:note-draft:${noteId}`;

export function readDraft(noteId: string): Draft | null {
  try {
    return JSON.parse(window.localStorage.getItem(draftKey(noteId)) ?? 'null') as Draft | null;
  } catch {
    return null;
  }
}

const baseOf = ({ note }: NoteDetailDTO): DraftBase => ({
  title: note.title,
  contentMd: note.contentMd,
  revision: note.revision,
});

const MODES = [
  { id: 'edit', label: 'Editar', icon: Pencil },
  { id: 'split', label: 'Vista dividida', icon: Columns2 },
  { id: 'preview', label: 'Vista previa', icon: Eye },
] as const;

/** Keeps a readable measure however wide the pane is. */
const MEASURE = 'px-[max(1.25rem,calc((100%-72ch)/2))] py-4';

/**
 * One note's title and body.
 *
 * The draft saves itself shortly after typing stops, and once more if the note
 * is left before that. Until the server has it, it also lives in this browser,
 * so neither a failed save, a conflict, nor switching tabs loses it. When
 * someone else changed the text meanwhile the autosave stops and the person
 * chooses which one stays.
 */
export function NoteEditor({
  detail,
  noteIndex,
  breadcrumbs,
  mode,
  splitAvailable,
  favorite,
  focus,
  onModeChange,
  onToggleFocus,
  onToggleFavorite,
  onDirtyChange,
  onSaveDraft,
  onDelete,
  onOpenNote,
  onCreateNote,
  reviewBar,
  asideOpen,
  onToggleAside,
  onShowExplorer,
}: {
  detail: NoteDetailDTO;
  noteIndex: Map<string, NoteRef>;
  /** Where the note sits: the hub first, then its folders. */
  breadcrumbs: { label: string; onClick: () => void }[];
  mode: EditorMode;
  splitAvailable: boolean;
  favorite: boolean;
  focus: boolean;
  onModeChange: (mode: EditorMode) => void;
  onToggleFocus: () => void;
  onToggleFavorite: () => void;
  onDirtyChange: (dirty: boolean) => void;
  onSaveDraft: (patch: { title: string; contentMd: string }, base: DraftBase) => Promise<boolean>;
  onDelete: () => void;
  onOpenNote: (id: string) => void;
  onCreateNote: (title: string) => void;
  /** State, decisions and destination, between the toolbar and the text. */
  reviewBar: ReactNode;
  asideOpen: boolean;
  onToggleAside: () => void;
  /** Narrow screens only. */
  onShowExplorer: () => void;
}) {
  const [stored] = useState(() => readDraft(detail.note.id));
  const [base, setBase] = useState<DraftBase>(stored?.base ?? baseOf(detail));
  const [title, setTitle] = useState(stored?.title ?? detail.note.title);
  const [contentMd, setContentMd] = useState(stored?.contentMd ?? detail.note.contentMd);
  // An empty note or a recovered draft opens ready to type, whatever the preference.
  const [writing, setWriting] = useState(Boolean(stored) || !detail.note.contentMd);
  const [state, setState] = useState<SaveState>('idle');
  // The text whose save failed: it is not retried until it changes.
  const failed = useRef('');
  const touched = useRef(false);
  const preview = useDeferredValue(contentMd);
  const [deleting, setDeleting] = useState(false);

  // Put away: restore it before changing anything.
  const locked = detail.note.status === 'archived' || detail.note.status === 'discarded';

  const dirty = title.trim() !== base.title || contentMd !== base.contentMd;
  const serverChanged =
    detail.note.title !== base.title || detail.note.contentMd !== base.contentMd;
  const sameAsServer =
    title.trim() === detail.note.title && contentMd === detail.note.contentMd;
  const conflict = dirty && serverChanged && !sameAsServer && state !== 'saving';

  const chosen: EditorMode = writing && mode === 'preview' ? 'edit' : mode;
  const shown: EditorMode = chosen === 'split' && !splitAvailable ? 'edit' : chosen;

  // A mode chosen afterwards (also from the keyboard) wins over that.
  const openedIn = useRef(mode);
  useEffect(() => {
    if (mode !== openedIn.current) setWriting(false);
  }, [mode]);

  function changeMode(next: EditorMode) {
    setWriting(false);
    onModeChange(next);
  }

  function adoptServer() {
    setBase(baseOf(detail));
    setTitle(detail.note.title);
    setContentMd(detail.note.contentMd);
    setState('idle');
  }

  // Nothing of ours to keep: follow the server.
  useEffect(() => {
    if (serverChanged && (!dirty || sameAsServer)) adoptServer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail.note.revision]);

  useEffect(() => {
    const key = draftKey(detail.note.id);
    if (dirty) window.localStorage.setItem(key, JSON.stringify({ title, contentMd, base }));
    else window.localStorage.removeItem(key);
  }, [detail.note.id, title, contentMd, base, dirty]);

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  async function save(from: DraftBase = base) {
    // The server trims the title; sending the trimmed value back into the
    // draft is what stops the autosave from firing again for the same edit.
    const payload = { title: title.trim() || 'Sin título', contentMd };

    setState('saving');
    if (await onSaveDraft(payload, from)) {
      setTitle((current) => (current === title ? payload.title : current));
      setBase({ ...payload, revision: from.revision });
      setState('saved');
    } else {
      failed.current = `${title}\n${contentMd}`;
      setState('error');
    }
  }

  useEffect(() => {
    if (!dirty || locked || conflict || state === 'saving') return;
    if (failed.current === `${title}\n${contentMd}`) return;

    const timer = setTimeout(() => void save(), AUTOSAVE_DELAY);
    return () => clearTimeout(timer);
    // `save` closes over the current draft, so the draft is the dependency.
    // `state` is here so text typed during a save is saved after it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, contentMd, locked, conflict, state]);

  const saveNow = () => {
    if (dirty && !locked && !conflict && state !== 'saving') void save();
  };

  // Leaving the note saves what the autosave had not sent yet.
  const leave = useRef(() => {});
  leave.current = () => {
    if (!touched.current || !dirty || locked || conflict) return;
    void onSaveDraft({ title: title.trim() || 'Sin título', contentMd }, base);
  };
  useEffect(() => () => leave.current(), []);

  const keys = useRef(saveNow);
  keys.current = saveNow;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.code === 'KeyS') {
        event.preventDefault();
        keys.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-border px-3 py-1.5">
        <ExplorerButton onClick={onShowExplorer} />

        <nav aria-label="Ruta de la nota" className="min-w-0 flex-1 basis-40">
          <ol className="flex min-w-0 items-center gap-0.5 text-xs text-muted-foreground">
            {breadcrumbs.map((crumb, index) => (
              <li key={`${index}-${crumb.label}`} className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  onClick={crumb.onClick}
                  className="max-w-32 truncate rounded-sm px-1 hover:bg-muted hover:text-foreground"
                >
                  {crumb.label}
                </button>
                <ChevronRight className="size-3" aria-hidden />
              </li>
            ))}
            <li aria-current="page" className="min-w-0 truncate px-1 text-foreground">
              {title || 'Sin título'}
            </li>
          </ol>
        </nav>

        <span role="status" className="text-xs text-muted-foreground">
          <SaveIndicator state={state} dirty={dirty} />
        </span>

        <div className="ml-auto flex items-center gap-0.5">
          <div
            role="group"
            aria-label="Modo del editor"
            className="flex items-center rounded-md border border-border p-px"
          >
            {MODES.filter((item) => item.id !== 'split' || splitAvailable).map((item) => (
              <Button
                key={item.id}
                variant={shown === item.id ? 'secondary' : 'ghost'}
                size="icon"
                className="size-6"
                onClick={() => changeMode(item.id)}
                aria-pressed={shown === item.id}
                aria-label={item.label}
                title={item.label}
              >
                <item.icon className="size-3.5" />
              </Button>
            ))}
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="size-control-sm"
            onClick={onToggleFavorite}
            aria-pressed={favorite}
            aria-label="Favorita"
            title={favorite ? 'Quitar de favoritas' : 'Añadir a favoritas'}
          >
            <Star className={cn('size-3.5', favorite && 'fill-current text-accent')} />
          </Button>
          {!focus && <AsideToggle open={asideOpen} onClick={onToggleAside} />}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-control-sm"
                aria-label="Más opciones de la nota"
                title="Más opciones"
              >
                <MoreHorizontal className="size-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onSelect={onToggleFocus} className="gap-2">
                {focus ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
                {focus ? 'Salir de concentración' : 'Modo concentración'}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="gap-2 text-destructive focus:text-destructive"
                onSelect={() => setDeleting(true)}
              >
                <Trash2 className="size-4" />
                Eliminar…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <AlertDialog open={deleting} onOpenChange={setDeleting}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>¿Eliminar «{detail.note.title}»?</AlertDialogTitle>
                <AlertDialogDescription>
                  Se borrará la nota con su historial y comentarios. Los enlaces que apunten a ella
                  quedarán sin destino.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction className={buttonVariants({ variant: 'destructive' })} onClick={onDelete}>Eliminar</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </header>

      {reviewBar}

      {conflict && (
        <div role="alert" className="space-y-1.5 border-b border-destructive/50 bg-destructive/10 px-3 py-2 text-xs">
          <p>
            La nota cambió en el servidor mientras la editabas. Tu texto sigue aquí y no se ha
            guardado.
          </p>
          <details>
            <summary className="cursor-pointer">Ver la versión del servidor</summary>
            <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-background p-2 text-2xs">
              {detail.note.title}
              {'\n\n'}
              {detail.note.contentMd}
            </pre>
          </details>
          <div className="flex flex-wrap gap-1.5">
            <ConfirmButton
              title="¿Sobrescribir con tu texto?"
              description="Se guardará como versión nueva. La del servidor queda en el historial."
              action="Sobrescribir"
              onConfirm={() => void save(baseOf(detail))}
            >
              <Button size="sm" variant="outline" className="h-control-sm text-2xs" disabled={locked}>
                Guardar el mío
              </Button>
            </ConfirmButton>
            <ConfirmButton
              title="¿Descartar tus cambios?"
              description="Tu texto sin guardar se perderá."
              action="Descartar"
              onConfirm={adoptServer}
            >
              <Button size="sm" variant="ghost" className="h-control-sm text-2xs">
                Usar el del servidor
              </Button>
            </ConfirmButton>
          </div>
        </div>
      )}
      {stored && dirty && !conflict && (
        <p className="border-b border-border px-3 py-1 text-2xs text-muted-foreground">
          Borrador sin guardar recuperado de este navegador.
        </p>
      )}

      <div className={cn(MEASURE, 'pb-0')}>
        <input
          value={title}
          onChange={(event) => {
            touched.current = true;
            setTitle(event.target.value);
          }}
          onBlur={saveNow}
          aria-label="Título de la nota"
          readOnly={locked}
          placeholder="Título de la nota"
          className="w-full min-w-0 rounded-sm bg-transparent text-2xl font-semibold tracking-tight"
        />
      </div>

      <div className={cn('grid min-h-0 flex-1', shown === 'split' && 'grid-cols-2 divide-x divide-border')}>
        {shown !== 'preview' && (
          <Textarea
            value={contentMd}
            readOnly={locked}
            onChange={(event) => {
              touched.current = true;
              setContentMd(event.target.value);
            }}
            onBlur={saveNow}
            spellCheck
            aria-label="Contenido en Markdown"
            placeholder={'Escribe en Markdown. Usa [[Otra nota]] para enlazar.'}
            className={cn(
              MEASURE,
              'h-full min-h-0 w-full resize-none rounded-none border-0 font-mono text-[13.5px] leading-7 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 dark:bg-transparent',
            )}
          />
        )}
        {shown !== 'edit' && (
          <div className={cn('min-h-0 overflow-y-auto', MEASURE)}>
            <MarkdownView
              source={shown === 'split' ? preview : contentMd}
              title={title}
              noteIndex={noteIndex}
              onOpenNote={onOpenNote}
              onCreateNote={onCreateNote}
              className="text-[15px] leading-7"
            />
          </div>
        )}
      </div>
    </div>
  );
}

function SaveIndicator({ state, dirty }: { state: SaveState; dirty: boolean }) {
  if (state === 'saving') {
    return (
      <span className="inline-flex items-center gap-1.5">
        <Loader2 className="size-3.5 animate-spin" />
        Guardando…
      </span>
    );
  }

  if (state === 'error' && dirty) {
    return (
      <span className="inline-flex items-center gap-1.5 text-destructive">
        <TriangleAlert className="size-3.5" />
        No se pudo guardar
      </span>
    );
  }

  if (dirty) return <span className="text-muted-foreground/70">Sin guardar…</span>;

  if (state === 'saved') {
    return (
      <span className="inline-flex items-center gap-1.5 animate-in fade-in-0">
        <Check className="size-3.5" />
        Guardado
      </span>
    );
  }

  return null;
}
