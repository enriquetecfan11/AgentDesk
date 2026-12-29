import type { ReactNode } from 'react';

/** The look shared by the review of a note and of a vault proposal. */
export const REVIEW_BUTTON = 'h-7 gap-1 px-2 text-[11px]';

export function Facts({ children }: { children: ReactNode }) {
  return <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[11px]">{children}</dl>;
}

export function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 gap-1">
      <dt className="shrink-0 text-muted-foreground">{term}:</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}
