'use client';

import {
  Check,
  FilePen,
  FilePlus2,
  MessageSquare,
  RefreshCw,
  TriangleAlert,
  Undo2,
} from 'lucide-react';
import { useEffect, useState } from 'react';

import { Loading } from '@/components/shared/states';
import { Timeline, type TimelineItem } from '@/components/notes/timeline';
import { api } from '@/lib/api-client';
import { VAULT_LABELS, type NoteSyncDTO } from '@/lib/obsidian/types';
import type { NoteDetailDTO, NoteReviewDTO, NoteVersionDTO } from '@/lib/types';

const REVIEWS: Record<NoteReviewDTO['kind'], Pick<TimelineItem, 'title' | 'icon' | 'tone'>> = {
  comment: { title: 'Comentario', icon: MessageSquare },
  changes_requested: { title: 'Cambios solicitados', icon: Undo2, tone: 'warning' },
  approval: { title: 'Aprobación', icon: Check, tone: 'success' },
};

/**
 * Versions, review comments and synchronisation of one note on a single line of
 * time. Each entry is a record that exists; nothing is inferred between them.
 */
export function NoteTimeline({
  detail,
  sync,
}: {
  detail: NoteDetailDTO;
  sync: NoteSyncDTO | null;
}) {
  const { id, revision } = detail.note;
  const [versions, setVersions] = useState<NoteVersionDTO[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    api
      .get<{ versions: NoteVersionDTO[] }>(`/api/notes/${id}/versions`)
      .then((data) => !cancelled && setVersions(data.versions))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [id, revision, attempt]);

  const log = sync?.log ?? [];
  const items: TimelineItem[] = [
    ...(versions ?? []).map((version) => ({
      id: `version-${version.version}`,
      at: version.createdAt,
      icon: version.version === 1 ? FilePlus2 : FilePen,
      title: `v${version.version} · ${version.reason}`,
      who: version.authorName,
      body: (
        <details>
          <summary className="cursor-pointer text-[11px] text-muted-foreground">
            Ver el texto
          </summary>
          <p className="mt-1 font-medium">{version.title}</p>
          <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted/40 p-2 text-[11px]">
            {version.contentMd}
          </pre>
        </details>
      ),
    })),
    ...detail.reviews.map((review) => ({
      ...REVIEWS[review.kind],
      id: `review-${review.id}`,
      at: review.createdAt,
      title: `${REVIEWS[review.kind].title} · v${review.version}${review.invalidatedAt ? ' · anulada' : ''}`,
      who: review.userName,
      body: review.body ? <p className="whitespace-pre-wrap break-words">{review.body}</p> : undefined,
    })),
    ...log.map((entry) => ({
      id: `log-${entry.id}`,
      at: entry.createdAt,
      icon: entry.level === 'error' ? TriangleAlert : RefreshCw,
      tone: entry.level === 'error' ? ('danger' as const) : undefined,
      title: entry.message,
      who: entry.vault ? `Obsidian · ${VAULT_LABELS[entry.vault]}` : 'Obsidian',
    })),
    // Finished jobs are already in the log; a failure may only be in the job.
    ...(sync?.jobs ?? [])
      .filter(
        (job) =>
          job.status !== 'succeeded' &&
          !(job.status === 'failed' && log.some((entry) => entry.message === job.error)),
      )
      .map((job) => ({
        id: `job-${job.id}`,
        at: job.createdAt,
        icon: job.status === 'failed' ? TriangleAlert : RefreshCw,
        tone: job.status === 'failed' ? ('danger' as const) : ('warning' as const),
        title:
          job.status === 'failed'
            ? (job.error ?? 'La sincronización falló')
            : 'Sincronización en cola',
        who: 'Obsidian',
      })),
  ];

  return (
    <>
      {failed && (
        <p role="alert" className="text-destructive">
          No se pudo cargar el historial de versiones.{' '}
          <button type="button" className="underline" onClick={() => setAttempt(attempt + 1)}>
            Reintentar
          </button>
        </p>
      )}
      {versions === null && !failed ? (
        <Loading />
      ) : (
        <Timeline items={items} />
      )}
      <p className="border-t border-border pt-2 text-[11px] text-muted-foreground">
        Incluye versiones, comentarios, aprobaciones y sincronización reciente. Los envíos a
        revisión, archivados, descartes o restauraciones sin comentario no se pueden mostrar aquí.
      </p>
    </>
  );
}
