'use client';

import { History } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { ConfirmButton } from '@/components/notes/confirm-button';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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

  async function run(action: NoteAction, text = '') {
    setBusy(true);
    const ok = await onTransition(action, text);
    setBusy(false);
    return ok;
  }

  return (
    <>
      {actionsFor(status).map((action) => {
        const button = (
          <Button
            key={action}
            size="sm"
            variant={action === 'approve' ? 'default' : 'outline'}
            className="h-7 px-2 text-[11px]"
            disabled={busy || disabled}
            onClick={
              action === 'archive' || action === 'discard'
                ? undefined
                : action === 'request_changes'
                  ? () => setAsking(true)
                  : () => void run(action)
            }
          >
            {NOTE_ACTION_LABELS[action]}
          </Button>
        );

        if (action !== 'archive' && action !== 'discard') return button;

        return (
          <ConfirmButton
            key={action}
            title={action === 'archive' ? '¿Archivar la nota?' : '¿Descartar la nota?'}
            description="Dejará de poder editarse hasta que la restaures."
            action={NOTE_ACTION_LABELS[action]}
            onConfirm={() => void run(action)}
          >
            {button}
          </ConfirmButton>
        );
      })}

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

export function VersionHistory({ noteId }: { noteId: string }) {
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState<NoteVersionDTO[] | null>(null);

  async function load() {
    setOpen(true);
    setVersions(null);
    try {
      const data = await api.get<{ versions: NoteVersionDTO[] }>(`/api/notes/${noteId}/versions`);
      setVersions(data.versions);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo cargar el historial');
      setOpen(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => void load()}>
        <History className="size-3.5" />
        Historial
      </Button>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Historial de versiones</DialogTitle>
          <DialogDescription>De la más reciente a la más antigua.</DialogDescription>
        </DialogHeader>
        {versions === null ? (
          <p className="text-xs text-muted-foreground">Cargando…</p>
        ) : (
          <ul className="max-h-[60vh] space-y-2 overflow-y-auto">
            {versions.map((version) => (
              <li key={version.version}>
                <details>
                  <summary className="cursor-pointer text-xs">
                    v{version.version} · {version.authorName} · {formatTimestamp(version.createdAt)} ·{' '}
                    {version.reason}
                    {version.category && ` · ${version.category}`}
                  </summary>
                  <p className="mt-1 text-xs font-medium">{version.title}</p>
                  <pre className="mt-1 whitespace-pre-wrap rounded-md border border-border bg-muted/40 p-2 text-[11px]">
                    {version.contentMd}
                  </pre>
                </details>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
