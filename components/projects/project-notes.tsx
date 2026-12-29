import Link from 'next/link';

import { StatusDot } from '@/components/notes/status-dot';
import { formatRelative } from '@/lib/dates';
import { NOTE_STATUS_LABELS } from '@/lib/notes/lifecycle';
import type { NoteListItemDTO } from '@/lib/types';

/** The notes that belong to a project. Reading and editing happen in Notas. */
export function ProjectNotes({ notes }: { notes: NoteListItemDTO[] }) {
  if (notes.length === 0) {
    return (
      <p className="px-6 py-24 text-center text-sm text-muted-foreground">
        Este proyecto no tiene notas.
      </p>
    );
  }

  return (
    <ul className="border-y border-border">
      {notes.map((note) => (
        <li key={note.id} className="border-b border-border/70 last:border-b-0 hover:bg-muted/40">
          <Link
            href={`/notes?note=${note.id}`}
            className="flex min-h-11 items-center gap-2 px-3 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <StatusDot status={note.status} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">{note.title}</span>
              {note.excerpt && (
                <span className="block truncate text-[11px] text-muted-foreground">
                  {note.excerpt}
                </span>
              )}
            </span>
            <span className="shrink-0 text-[11px] text-muted-foreground">
              {NOTE_STATUS_LABELS[note.status]}
            </span>
            <span className="hidden shrink-0 text-[11px] text-muted-foreground sm:block">
              {note.authorName} · {formatRelative(note.updatedAt)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
