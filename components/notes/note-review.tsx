'use client';

import { Archive } from 'lucide-react';
import { useEffect, useState } from 'react';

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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api-client';
import { formatTimestamp } from '@/lib/dates';
import { actionsFor, NOTE_ACTION_LABELS, type NoteAction } from '@/lib/notes/lifecycle';
import type { NoteStatus } from '@/lib/notes/lifecycle';
import type { NoteDetailDTO, NoteReviewDTO, NoteVersionDTO } from '@/lib/types';

const REVIEW_LABELS: Record<NoteReviewDTO['kind'], string> = {
  comment: 'Comentario',
  changes_requested: 'Cambios solicitados',
  approval: 'Aprobación',
};

/** The decisions available from the note's state. */
export function NoteActions({
  status,
  disabled,
  onTransition,
}: {
  status: NoteStatus;
  disabled: boolean;
  onTransition: (action: NoteAction, comment: string) => Promise<boolean>;
}) {
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [comment, setComment] = useState('');
  const [confirming, setConfirming] = useState<NoteAction | null>(null);

  async function run(action: NoteAction, text = '') {
    setBusy(true);
    const ok = await onTransition(action, text);
    setBusy(false);
    return ok;
  }

  const actions = actionsFor(status);
  const away: NoteAction[] = actions.filter((action) => action === 'archive' || action === 'discard');

  return (
    <>
      {actions
        .filter((action) => !away.includes(action))
        .map((action) => (
          <Button
            key={action}
            size="sm"
            variant={action === 'approve' ? 'default' : 'outline'}
            className="h-7 px-2 text-[11px]"
            disabled={busy || disabled}
            onClick={() =>
              action === 'request_changes' ? setAsking(true) : void run(action)
            }
          >
            {NOTE_ACTION_LABELS[action]}
          </Button>
        ))}

      {away.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="size-7 text-muted-foreground"
              disabled={busy || disabled}
              aria-label="Archivar o descartar"
              title="Archivar o descartar"
            >
              <Archive className="size-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {away.map((action) => (
              <DropdownMenuItem key={action} onSelect={() => setConfirming(action)}>
                {NOTE_ACTION_LABELS[action]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirming === 'archive' ? '¿Archivar la nota?' : '¿Descartar la nota?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Dejará de poder editarse hasta que la restaures.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirming && void run(confirming)}>
              {confirming && NOTE_ACTION_LABELS[confirming]}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Pedir cambios</DialogTitle>
            <DialogDescription>El agente leerá este comentario.</DialogDescription>
          </DialogHeader>
          <Textarea
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            rows={4}
            maxLength={4000}
            aria-label="Qué cambios pides"
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAsking(false)}>
              Cancelar
            </Button>
            <Button
              disabled={busy || !comment.trim()}
              onClick={async () => {
                if (await run('request_changes', comment.trim())) {
                  setComment('');
                  setAsking(false);
                }
              }}
            >
              Pedir cambios
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function NoteComments({
  reviews,
  onComment,
}: {
  reviews: NoteDetailDTO['reviews'];
  onComment: (body: string) => Promise<boolean>;
}) {
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <div className="space-y-1.5">
      {reviews.length === 0 && (
        <p className="text-xs text-muted-foreground">Sin comentarios de revisión.</p>
      )}
      <ul className="space-y-1.5">
        {reviews.map((review) => (
          <li key={review.id} className="text-xs">
            <span className="text-[11px] text-muted-foreground">
              {REVIEW_LABELS[review.kind]} · v{review.version} · {review.userName} ·{' '}
              {formatTimestamp(review.createdAt)}
              {review.invalidatedAt && ' · anulada'}
            </span>
            {review.body && <p className="whitespace-pre-wrap">{review.body}</p>}
          </li>
        ))}
      </ul>
      <Textarea
        value={comment}
        onChange={(event) => setComment(event.target.value)}
        rows={2}
        maxLength={4000}
        placeholder="Comentario para el agente"
        aria-label="Comentario de revisión"
        className="text-xs"
      />
      <Button
        size="sm"
        variant="outline"
        className="h-7 text-[11px]"
        disabled={busy || !comment.trim()}
        onClick={async () => {
          setBusy(true);
          if (await onComment(comment.trim())) setComment('');
          setBusy(false);
        }}
      >
        Comentar
      </Button>
    </div>
  );
}

/** Every version of the note, newest first, loaded when the tab is shown. */
export function VersionHistory({ noteId, revision }: { noteId: string; revision: number }) {
  const [versions, setVersions] = useState<NoteVersionDTO[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    api
      .get<{ versions: NoteVersionDTO[] }>(`/api/notes/${noteId}/versions`)
      .then((data) => !cancelled && setVersions(data.versions))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [noteId, revision, attempt]);

  if (failed) {
    return (
      <p role="alert" className="text-xs text-destructive">
        No se pudo cargar el historial.{' '}
        <button type="button" className="underline" onClick={() => setAttempt(attempt + 1)}>
          Reintentar
        </button>
      </p>
    );
  }
  if (versions === null) return <p className="text-xs text-muted-foreground">Cargando…</p>;

  return (
    <ul className="space-y-1">
      {versions.map((version) => (
        <li key={version.version} className="rounded-md border border-border px-2 py-1.5">
          <details>
            <summary className="cursor-pointer text-xs">
              <span className="font-medium">v{version.version}</span> · {version.reason}
              <span className="block text-[11px] text-muted-foreground">
                {version.authorName} · {formatTimestamp(version.createdAt)}
                {version.category && ` · ${version.category}`}
              </span>
            </summary>
            <p className="mt-2 text-xs font-medium">{version.title}</p>
            <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted/40 p-2 text-[11px]">
              {version.contentMd}
            </pre>
          </details>
        </li>
      ))}
    </ul>
  );
}
