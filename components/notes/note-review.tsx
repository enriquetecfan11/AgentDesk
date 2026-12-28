'use client';

import { History } from 'lucide-react';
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
import { formatTimestamp } from '@/lib/dates';
import {
  actionsFor,
  NOTE_ACTION_LABELS,
  NOTE_STATUS_LABELS,
  type NoteAction,
} from '@/lib/notes/lifecycle';
import type { NoteDetailDTO, NoteReviewDTO, NoteVersionDTO } from '@/lib/types';

const REVIEW_LABELS: Record<NoteReviewDTO['kind'], string> = {
  comment: 'Comentario',
  changes_requested: 'Cambios solicitados',
  approval: 'Aprobación',
};

/** Status, the review decisions available from it, comments and history. */
export function NoteReview({
  detail,
  onTransition,
  onComment,
}: {
  detail: NoteDetailDTO;
  onTransition: (action: NoteAction, comment: string) => Promise<boolean>;
  onComment: (body: string) => Promise<boolean>;
}) {
  const { note, reviews } = detail;
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<boolean>) {
    setBusy(true);
    if (await action()) setComment('');
    setBusy(false);
  }

  return (
    <div className="border-b border-border px-3 py-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded-full border border-border px-2 py-0.5 text-[11px]">
          {NOTE_STATUS_LABELS[note.status]}
        </span>
        <span className="text-[11px] text-muted-foreground">
          v{note.version}
          {note.approvedVersion !== null && ` · aprobada la v${note.approvedVersion}`}
          {note.originAuthor && ` · origen declarado: ${note.originAuthor}`}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-1">
          {actionsFor(note.status).map((action) => (
            <Button
              key={action}
              size="sm"
              variant={action === 'approve' ? 'default' : 'outline'}
              className="h-7 px-2 text-[11px]"
              disabled={busy || (action === 'request_changes' && !comment.trim())}
              title={action === 'request_changes' ? 'Escribe antes qué cambios pides' : undefined}
              onClick={() => void run(() => onTransition(action, comment.trim()))}
            >
              {NOTE_ACTION_LABELS[action]}
            </Button>
          ))}
          <VersionHistory noteId={note.id} />
        </div>
      </div>

      {note.status === 'approved' && (
        <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-500">
          Cambiar el título o el contenido anula la aprobación.
        </p>
      )}

      <details className="mt-1">
        <summary className="cursor-pointer select-none text-[11px] text-muted-foreground">
          Revisión ({reviews.length})
        </summary>
        <ul className="mt-1.5 max-h-32 space-y-1 overflow-y-auto">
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
        <div className="mt-1.5 flex items-end gap-1.5">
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
            className="h-8 text-xs"
            disabled={busy || !comment.trim()}
            onClick={() => void run(() => onComment(comment.trim()))}
          >
            Comentar
          </Button>
        </div>
      </details>
    </div>
  );
}

function VersionHistory({ noteId }: { noteId: string }) {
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
      <Button size="sm" variant="ghost" className="h-7 gap-1 px-2 text-[11px]" onClick={() => void load()}>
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
