'use client';

import { FolderTree, PanelRight } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';

import { Panel, useWideScreen } from '@/components/notes/panel';
import { Button } from '@/components/ui/button';
import { useStored } from '@/hooks/use-stored';
import { VAULT_LABELS, type VaultId } from '@/lib/obsidian/types';
import { cn } from '@/lib/utils';

/**
 * The frame shared by AgentDesk notes and both vaults: one explorer, the content
 * and, on request, a panel on the right. Only the frame is shared; each side
 * keeps its own data and behaviour.
 */
export function KnowledgeLayout({
  explorer,
  explorerOpen,
  onExplorerOpenChange,
  children,
}: {
  explorer: ReactNode;
  /** Narrow screens only: the explorer is a sheet there. */
  explorerOpen: boolean;
  onExplorerOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <div className="flex h-full min-h-0">
      <Panel
        id="knowledge-explorer"
        label="explorador"
        side="left"
        initialWidth={300}
        min={240}
        max={440}
        open={explorerOpen}
        onOpenChange={onExplorerOpenChange}
      >
        {explorer}
      </Panel>
      {children}
    </div>
  );
}

/**
 * Whether the right panel is open. Closed until asked for. The choice is
 * remembered on wide screens; a sheet never opens by itself.
 */
export function useAsideState(): [boolean, (open: boolean) => void] {
  const wide = useWideScreen();
  const [docked, setDocked] = useStored('agentdesk:notes:aside-open', false);
  const [sheet, setSheet] = useState(false);
  return wide ? [docked, setDocked] : [sheet, setSheet];
}

export function AsidePanel({
  open,
  onOpenChange,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const wide = useWideScreen();
  if (wide && !open) return null;

  return (
    <Panel
      id="knowledge-aside"
      label="panel de detalles"
      side="right"
      initialWidth={320}
      min={260}
      max={480}
      open={open}
      onOpenChange={onOpenChange}
      onClose={() => onOpenChange(false)}
    >
      {children}
    </Panel>
  );
}

export function AsideToggle({ open, onClick }: { open: boolean; onClick: () => void }) {
  return (
    <Button
      variant={open ? 'secondary' : 'ghost'}
      size="icon"
      className="size-control-sm"
      onClick={onClick}
      aria-pressed={open}
      aria-label="Propiedades, actividad y enlaces"
      title="Propiedades, actividad y enlaces (Ctrl Alt I)"
    >
      <PanelRight className="size-3.5" />
    </Button>
  );
}

/** Narrow screens: brings the explorer back. */
export function ExplorerButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-control-sm shrink-0 lg:hidden"
      onClick={onClick}
      aria-label="Explorador"
      title="Explorador"
    >
      <FolderTree className="size-4" />
    </Button>
  );
}

export type Source = 'agentdesk' | VaultId;

const SOURCES: { id: Source; label: string; href: string }[] = [
  { id: 'agentdesk', label: 'AgentDesk', href: '/notes' },
  { id: 'main', label: VAULT_LABELS.main, href: '/notes/vault?vault=main' },
  { id: 'discarded', label: VAULT_LABELS.discarded, href: '/notes/vault?vault=discarded' },
];

/** AgentDesk or one of the vaults, at the top of the explorer. */
export function SourceSwitcher({
  current,
  onVault,
}: {
  current: Source;
  /** Inside the vaults, changing vault does not navigate. */
  onVault?: (vault: VaultId) => void;
}) {
  return (
    <nav aria-label="Origen de las notas">
      <ul className="flex gap-px rounded-md border border-border p-px">
        {SOURCES.map((source) => {
          const active = source.id === current;
          const className = cn(
            'block w-full truncate rounded-sm px-1.5 py-1 text-center text-2xs transition-colors',
            active ? 'bg-muted font-medium' : 'text-muted-foreground hover:bg-muted/60',
          );
          const { id } = source;

          return (
            <li key={id} className="min-w-0 flex-1">
              {onVault && id !== 'agentdesk' ? (
                <button
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onVault(id)}
                  className={className}
                >
                  {source.label}
                </button>
              ) : (
                <Link
                  href={source.href}
                  aria-current={active ? 'page' : undefined}
                  className={className}
                >
                  {source.label}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
