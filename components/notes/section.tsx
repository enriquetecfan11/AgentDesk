'use client';

import { ChevronRight } from 'lucide-react';
import { useId, type ReactNode } from 'react';

import { useStored } from '@/hooks/use-stored';
import { cn } from '@/lib/utils';

/** A titled block that folds away and remembers it. */
export function Section({
  id,
  title,
  defaultOpen = true,
  children,
}: {
  /** Key under which the choice is remembered. */
  id: string;
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useStored(`agentdesk:section:${id}`, defaultOpen);
  const panel = useId();

  return (
    <section>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => setOpen(!open)}
          className="flex w-full items-center gap-1 rounded-md px-1 py-1 text-left text-[11px] font-medium uppercase tracking-wide text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronRight
            className={cn('size-3 transition-transform', open && 'rotate-90')}
            aria-hidden
          />
          {title}
        </button>
      </h3>
      {open && (
        <div id={panel} className="space-y-2 px-1 pb-1 pt-1 animate-in fade-in-0">
          {children}
        </div>
      )}
    </section>
  );
}
