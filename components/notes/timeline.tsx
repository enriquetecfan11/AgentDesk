'use client';

import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { EmptyState } from '@/components/shared/states';
import { formatTimestamp } from '@/lib/dates';
import { cn } from '@/lib/utils';

export type TimelineItem = {
  id: string;
  /** ISO date the event carries. */
  at: string;
  icon: LucideIcon;
  tone?: 'success' | 'warning' | 'danger';
  title: string;
  who?: string;
  body?: ReactNode;
};

const TONES = {
  success: 'border-success text-success',
  warning: 'border-warning text-warning',
  danger: 'border-destructive text-destructive',
};

/** What happened, newest first. It only shows what it is given. */
export function Timeline({ items }: { items: TimelineItem[] }) {
  if (items.length === 0) {
    return <EmptyState variant="inline" title="Sin actividad registrada." />;
  }
  const sorted = [...items].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  return (
    <ol className="text-xs">
      {sorted.map((item) => (
        <li key={item.id} className="group relative flex gap-2 pb-3 last:pb-0">
          <span
            aria-hidden
            className="absolute bottom-0 left-[11px] top-6 w-px bg-border group-last:hidden"
          />
          <span
            aria-hidden
            className={cn(
              'grid size-6 shrink-0 place-items-center rounded-full border border-border bg-background text-muted-foreground',
              item.tone && TONES[item.tone],
            )}
          >
            <item.icon className="size-3" />
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <p className="break-words font-medium">{item.title}</p>
            <p className="text-2xs text-muted-foreground">
              {item.who && `${item.who} · `}
              <time dateTime={item.at}>{formatTimestamp(item.at)}</time>
            </p>
            {item.body}
          </div>
        </li>
      ))}
    </ol>
  );
}
