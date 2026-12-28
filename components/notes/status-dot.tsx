import type { NoteStatus } from '@/lib/notes/lifecycle';
import { cn } from '@/lib/utils';

/** Only the theme's semantic colours; the label always travels next to it. */
const COLOR: Record<NoteStatus, string> = {
  draft: 'bg-muted-foreground/50',
  pending_review: 'bg-warning',
  in_review: 'bg-accent',
  changes_requested: 'bg-destructive',
  approved: 'bg-success',
  archived: 'bg-muted-foreground/30',
  discarded: 'bg-muted-foreground/30',
};

export function StatusDot({ status, className }: { status: NoteStatus; className?: string }) {
  return (
    <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', COLOR[status], className)} />
  );
}
