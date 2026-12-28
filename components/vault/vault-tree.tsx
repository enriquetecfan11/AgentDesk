'use client';

import { ChevronRight, FileText, Folder, Image as ImageIcon, Paperclip, TriangleAlert } from 'lucide-react';
import { useMemo } from 'react';

import { useStored } from '@/hooks/use-stored';
import { VAULT_LABELS, type VaultId } from '@/lib/obsidian/types';
import { cn } from '@/lib/utils';
import { baseName, isImagePath, parentDir } from '@/lib/vault/meta';
import type { VaultEntryDTO } from '@/lib/vault/types';

export type Folderish = { vault: VaultId; path: string };

const VAULTS: VaultId[] = ['main', 'discarded'];

/** Both vaults as folders and files, folders first. */
export function VaultTree({
  entries,
  selectedId,
  folder,
  onOpen,
  onFolder,
}: {
  entries: VaultEntryDTO[];
  selectedId: string | null;
  /** Where new notes go. */
  folder: Folderish;
  onOpen: (id: string) => void;
  onFolder: (folder: Folderish) => void;
}) {
  const [opened, setOpened] = useStored<string[]>('agentdesk:vault:opened', ['main/', 'discarded/']);

  const children = useMemo(() => {
    const map = new Map<string, VaultEntryDTO[]>();
    for (const entry of entries) {
      const key = `${entry.vault}/${parentDir(entry.path)}`;
      const list = map.get(key);
      if (list) list.push(entry);
      else map.set(key, [entry]);
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          Number(b.kind === 'folder') - Number(a.kind === 'folder') ||
          baseName(a.path).localeCompare(baseName(b.path), 'es', { numeric: true }),
      );
    }
    return map;
  }, [entries]);

  const toggle = (key: string) =>
    setOpened((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    );

  const row = (depth: number, active: boolean) => ({
    style: { paddingLeft: depth * 12 + 6 },
    className: cn(
      'flex w-full min-w-0 items-center gap-1.5 rounded-md py-1 pr-2 text-left text-xs transition-colors hover:bg-muted/60',
      active && 'bg-muted font-medium',
    ),
  });

  const folderRow = (vault: VaultId, path: string, name: string, depth: number) => {
    const key = `${vault}/${path}`;
    const open = opened.includes(key);
    const active = !selectedId && folder.vault === vault && folder.path === path;
    return (
      <li key={key} role="treeitem" aria-expanded={open} aria-selected={active}>
        <button
          type="button"
          {...row(depth, active)}
          onClick={() => {
            onFolder({ vault, path });
            toggle(key);
          }}
        >
          <ChevronRight className={cn('size-3 shrink-0 transition-transform', open && 'rotate-90')} aria-hidden />
          <Folder className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="truncate">{name}</span>
        </button>
        {open && (
          <ul role="group">
            {(children.get(key) ?? []).map((entry) =>
              entry.kind === 'folder'
                ? folderRow(vault, entry.path, baseName(entry.path), depth + 1)
                : fileRow(entry, depth + 1),
            )}
          </ul>
        )}
      </li>
    );
  };

  const fileRow = (entry: VaultEntryDTO, depth: number) => {
    const Icon = entry.problem
      ? TriangleAlert
      : entry.kind === 'note'
        ? FileText
        : isImagePath(entry.path)
          ? ImageIcon
          : Paperclip;
    return (
      <li key={entry.id} role="treeitem" aria-selected={selectedId === entry.id}>
        <button
          type="button"
          title={entry.problem ?? entry.path}
          {...row(depth, selectedId === entry.id)}
          onClick={() => onOpen(entry.id)}
        >
          <span className="size-3 shrink-0" />
          <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="truncate">{entry.kind === 'note' ? entry.title : baseName(entry.path)}</span>
        </button>
      </li>
    );
  };

  return (
    <ul role="tree" aria-label="Archivos de los vaults">
      {VAULTS.map((vault) => folderRow(vault, '', `Vault ${VAULT_LABELS[vault].toLowerCase()}`, 0))}
    </ul>
  );
}
