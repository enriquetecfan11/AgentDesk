import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { EmptyState } from '@/components/shared/states';
import { cn } from '@/lib/utils';

export const PANEL_LINK =
  'inline-flex items-center gap-1 rounded-sm text-2xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * Visibility of the row at `index`: `base` rows always, up to `tall` of them on
 * big screens. A panel never shows more than that; its footer leads to the rest.
 */
export const rowLimit = (index: number, base: number, tall: number) =>
  index >= tall ? 'hidden' : index >= base ? 'hidden tall:flex' : undefined;

export function PanelLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={PANEL_LINK}>
      {children}
      <ArrowRight className="size-3" aria-hidden />
    </Link>
  );
}

/**
 * A box of Inicio. Where the page fits the viewport the box takes its grid cell
 * and its body scrolls if the rows do not fit, so nothing is ever cut off.
 */
export function HomePanel({
  id,
  title,
  header,
  count,
  footer,
  className,
  children,
}: {
  id: string;
  title: string;
  /** Replaces the visible title; `title` then only names the region. */
  header?: ReactNode;
  count?: number;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-label={title}
      className={cn(
        'flex min-w-0 scroll-mt-3 flex-col overflow-hidden rounded-md border border-border fit:min-h-0',
        className,
      )}
    >
      <header className="flex h-9 shrink-0 items-center gap-2 border-b border-border bg-muted/40 px-gutter">
        {header ?? <h2 className="truncate text-xs font-semibold">{title}</h2>}
        {count !== undefined && count > 0 && (
          <span className="text-xs tabular-nums text-muted-foreground">{count}</span>
        )}
      </header>
      <div className="fit:min-h-0 fit:flex-1 fit:overflow-y-auto">{children}</div>
      {footer && (
        <footer className="flex min-h-8 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-border px-3 py-1">
          {footer}
        </footer>
      )}
    </section>
  );
}

export function PanelEmpty({ children }: { children: ReactNode }) {
  return <EmptyState variant="compact" title={children} />;
}
