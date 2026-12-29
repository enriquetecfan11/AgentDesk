import type { ReactNode } from 'react';
import { EmptyState } from '@/components/shared/states';

/** A titled, bordered block of the agent page. */
export function AgentPanel({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-md border border-border bg-card">
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-border px-gutter py-2">
        <h2 className="text-sm font-medium">{title}</h2>
        {description && <p className="text-2xs text-muted-foreground">{description}</p>}
        {action && <div className="ml-auto">{action}</div>}
      </header>
      {children}
    </section>
  );
}

export function PanelEmpty({ children }: { children: ReactNode }) {
  return <EmptyState variant="panel" title={children} />;
}
