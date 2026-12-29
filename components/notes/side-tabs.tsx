'use client';

import type { LucideIcon } from 'lucide-react';
import type { KeyboardEvent, ReactNode } from 'react';

import { useStored } from '@/hooks/use-stored';
import { cn } from '@/lib/utils';

export type SideTab = {
  id: 'properties' | 'activity' | 'links';
  label: string;
  icon: LucideIcon;
  content: ReactNode;
  /** A small count or warning next to the label. */
  mark?: ReactNode;
};

/** The tabs of the right panel, the same for notes and vault files. */
export function SideTabs({ label, tabs }: { label: string; tabs: SideTab[] }) {
  const [chosen, setChosen] = useStored<string>('agentdesk:notes:details-tab', 'properties');
  const current = tabs.find((tab) => tab.id === chosen) ?? tabs[0];

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = tabs[(tabs.indexOf(current) + step + tabs.length) % tabs.length];
    setChosen(next.id);
    event.currentTarget.querySelector<HTMLButtonElement>(`#side-tab-${next.id}`)?.focus();
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        role="tablist"
        aria-label={label}
        onKeyDown={move}
        className="flex shrink-0 gap-0.5 border-b border-border px-2 pb-1"
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            id={`side-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={tab.id === current.id}
            aria-controls={`side-panel-${tab.id}`}
            tabIndex={tab.id === current.id ? 0 : -1}
            onClick={() => setChosen(tab.id)}
            className={cn(
              'flex h-8 min-w-0 flex-1 items-center justify-center gap-1 rounded-md text-xs text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground',
              tab.id === current.id && 'bg-muted font-medium text-foreground',
            )}
          >
            <tab.icon className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{tab.label}</span>
            {tab.mark}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`side-panel-${current.id}`}
        aria-labelledby={`side-tab-${current.id}`}
        className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-2 text-xs animate-in fade-in-0"
      >
        {current.content}
      </div>
    </div>
  );
}
