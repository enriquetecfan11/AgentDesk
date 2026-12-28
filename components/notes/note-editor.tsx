'use client';

import { ArrowLeft, Check, Eye, Info, Loader2, Pencil, Trash2, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { ConfirmButton } from '@/components/notes/confirm-button';
import { MarkdownView } from '@/components/notes/markdown-view';
import { NoteActions } from '@/components/notes/note-review';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { NOTE_STATUS_LABELS, type NoteAction } from '@/lib/notes/lifecycle';
import type { NoteDetailDTO, NoteRef } from '@/lib/types';

const AUTOSAVE_DELAY = 900;

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

/** The text a draft was started from. */
export type DraftBase = { title: string; contentMd: string; revision: number };
type Draft = { title: string; contentMd: string; base: DraftBase };

export const draftKey = (noteId: string) => `agentdesk:note-draft:${noteId}`;

function readDraft(noteId: string): Draft | null {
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

/**
 * One note's title and body.
 *
 * The draft saves itself shortly after typing stops. Until the server has it,
 * it also lives in this browser, so neither a failed save, a conflict, nor
 * leaving the note loses it. When someone else changed the text meanwhile the
 * autosave stops and the person chooses which one stays.
 */
export function NoteEditor({
  detail,
  noteIndex,
  onSaveDraft,
  onDelete,
  onOpenNote,
  onCreateNote,
  onBack,
  onTransition,
  onShowDetails,
}: {
  detail: NoteDetailDTO;
  noteIndex: Map<string, NoteRef>;
  onSaveDraft: (patch: { title: string; contentMd: string }, base: DraftBase) => Promise<boolean>;
  onDelete: () => void;
  onOpenNote: (id: string) => void;
  onCreateNote: (title: string) => void;
  onBack: () => void;
  onTransition: (action: NoteAction, comment: string) => Promise<boolean>;
  /** Narrow screens only. */
  onShowDetails?: () => void;
}) {
  const [stored] = useState(() => readDraft(detail.note.id));
  const [base, setBase] = useState<DraftBase>(stored?.base ?? baseOf(detail));
  const [title, setTitle] = useState(stored?.title ?? detail.note.title);
  const [contentMd, setContentMd] = useState(stored?.contentMd ?? detail.note.contentMd);
  const [mode, setMode] = useState<'edit' | 'preview'>(
    stored || !detail.note.contentMd ? 'edit' : 'preview',
  );
  const [state, setState] = useState<SaveState>('idle');
  // The text whose save failed: it is not retried until it changes.
  const failed = useRef('');

  // Put away: restore it before changing anything.
  const locked = detail.note.status === 'archived' || detail.note.status === 'discarded';

  const dirty = title.trim() !== base.title || contentMd !== base.contentMd;
  const serverChanged =
    detail.note.title !== base.title || detail.note.contentMd !== base.contentMd;
  const sameAsServer =
    title.trim() === detail.note.title && contentMd === detail.note.contentMd;
  const conflict = dirty && serverChanged && !sameAsServer && state !== 'saving';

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

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <Button
          variant="ghost"
          size="icon"
          className="size-8 sm:hidden"
          onClick={onBack}
          aria-label="Volver a la lista"
        >
          <ArrowLeft className="size-4" />
        </Button>

        <span className="rounded-full border border-border px-2 py-0.5 text-[11px]">
          {NOTE_STATUS_LABELS[detail.note.status]} · v{detail.note.version}
        </span>
        <span role="status" className="text-xs text-muted-foreground">
          <SaveIndicator state={state} dirty={dirty} />
        </span>

        <div className="ml-auto flex flex-wrap items-center gap-1">
          <NoteActions
            status={detail.note.status}
            // A decision is about the saved text, never about a draft.
            disabled={dirty}
            onTransition={onTransition}
          />
          <Button
            variant={mode === 'edit' ? 'secondary' : 'ghost'}
            size="icon"
            className="size-8"
            onClick={() => setMode('edit')}
            aria-pressed={mode === 'edit'}
            aria-label="Editar"
            title="Editar"
          >
            <Pencil className="size-3.5" />
          </Button>
          <Button
            variant={mode === 'preview' ? 'secondary' : 'ghost'}
            size="icon"
            className="size-8"
            onClick={() => setMode('preview')}
            aria-pressed={mode === 'preview'}
            aria-label="Vista previa"
            title="Vista previa"
          >
            <Eye className="size-3.5" />
          </Button>
          {onShowDetails && (
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              onClick={onShowDetails}
              aria-label="Detalles de la nota"
              title="Detalles"
            >
              <Info className="size-3.5" />
            </Button>
          )}
          <ConfirmButton
            title={`¿Eliminar «${detail.note.title}»?`}
            description="Se borrará la nota con su historial y comentarios. Los enlaces que apunten a ella quedarán sin destino."
            action="Eliminar"
            onConfirm={onDelete}
          >
            <Button
              variant="ghost"
              size="icon"
              className="size-8 text-muted-foreground hover:text-destructive"
              aria-label={`Eliminar la nota ${detail.note.title}`}
            >
              <Trash2 className="size-4" />
            </Button>
          </ConfirmButton>
        </div>
      </header>

      {conflict && (
        <div role="alert" className="space-y-1.5 border-b border-destructive/50 bg-destructive/10 px-3 py-2 text-xs">
          <p>
            La nota cambió en el servidor mientras la editabas. Tu texto sigue aquí y no se ha
            guardado.
          </p>
          <details>
            <summary className="cursor-pointer">Ver la versión del servidor</summary>
            <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-background p-2 text-[11px]">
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
              <Button size="sm" variant="outline" className="h-7 text-[11px]" disabled={locked}>
                Guardar el mío
              </Button>
            </ConfirmButton>
            <ConfirmButton
              title="¿Descartar tus cambios?"
              description="Tu texto sin guardar se perderá."
              action="Descartar"
              onConfirm={adoptServer}
            >
              <Button size="sm" variant="ghost" className="h-7 text-[11px]">
                Usar el del servidor
              </Button>
            </ConfirmButton>
          </div>
        </div>
      )}
      {stored && dirty && !conflict && (
        <p className="border-b border-border px-3 py-1 text-[11px] text-muted-foreground">
          Borrador sin guardar recuperado de este navegador.
        </p>
      )}

      <div className="border-b border-border px-3 py-2">
        <Input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onBlur={saveNow}
          aria-label="Título de la nota"
          readOnly={locked}
          placeholder="Título de la nota"
          className="h-9 min-w-0 border-0 px-1 text-base font-semibold shadow-none focus-visible:ring-0 dark:bg-transparent"
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {mode === 'edit' ? (
          <Textarea
            value={contentMd}
            readOnly={locked}
            onChange={(event) => setContentMd(event.target.value)}
            onBlur={saveNow}
            spellCheck
            placeholder={'# Título\n\nEscribe en Markdown. Usa [[Otra nota]] para enlazar.'}
            className="min-h-full resize-none rounded-none border-0 px-4 py-3 font-mono text-[13px] leading-relaxed shadow-none focus-visible:ring-0 dark:bg-transparent"
          />
        ) : (
          <div className="px-4 py-3">
            <MarkdownView
              source={contentMd}
              title={title}
              noteIndex={noteIndex}
              onOpenNote={onOpenNote}
              onCreateNote={onCreateNote}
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
      <span className="inline-flex items-center gap-1.5">
        <Check className="size-3.5" />
        Guardado
      </span>
    );
  }

  return null;
}
