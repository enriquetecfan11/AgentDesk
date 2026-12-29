import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

/** A titled box of Inicio, with the way to the full screen in its header. */
export function HomeBlock({
  id,
  title,
  count,
  href,
  linkLabel = 'Ver todo',
  tone,
  children,
}: {
  id: string;
  title: string;
  count?: number;
  href: string;
  linkLabel?: string;
  tone?: 'danger';
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-3 overflow-hidden rounded-md border border-border"
    >
      <header className="flex h-9 items-center gap-2 border-b border-border bg-muted/40 px-3">
        <h2
          id={`${id}-title`}
          className={cn('text-xs font-semibold', tone === 'danger' && 'text-destructive')}
        >
          {title}
        </h2>
        {count !== undefined && count > 0 && (
          <span className="text-xs tabular-nums text-muted-foreground">{count}</span>
        )}
        <Link
          href={href}
          className="ml-auto inline-flex items-center gap-1 rounded text-[11px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {linkLabel}
          <span className="sr-only"> de {title}</span>
          <ArrowRight className="size-3" aria-hidden />
        </Link>
      </header>
      {children}
    </section>
  );
}

export function HomeEmpty({ children }: { children: ReactNode }) {
  return <p className="px-3 py-3 text-xs text-muted-foreground">{children}</p>;
}
