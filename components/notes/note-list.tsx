'use client';

import {
  ArrowDownUp,
  Bot,
  Link2,
  MoreHorizontal,
  RefreshCw,
  Star,
  TriangleAlert,
  User,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { StatusDot } from '@/components/notes/status-dot';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { formatTimestamp } from '@/lib/dates';
import {
  actionsFor,
  NOTE_ACTION_LABELS,
  NOTE_STATUS_LABELS,
  type NoteAction,
} from '@/lib/notes/lifecycle';
import { SYNC_STATUS_LABELS, type SyncStatus } from '@/lib/obsidian/types';
import type { NoteListItemDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

export function SortMenu({
  sort,
  searching,
  onChange,
}: {
  sort: string;
  searching: boolean;
  onChange: (sort: string) => void;
}) {
  const options = [
    { value: '', label: searching ? 'Relevancia' : 'Modificación' },
    ...(searching ? [{ value: 'updated', label: 'Modificación' }] : []),
    { value: 'created', label: 'Creación' },
    { value: 'title', label: 'Título' },
  ];
  const value = !searching && sort === 'updated' ? '' : sort;
  const current = options.find((option) => option.value === value) ?? options[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-1 px-2 text-[11px] text-muted-foreground"
          aria-label={`Ordenar por: ${current.label}`}
        >
          <ArrowDownUp className="size-3.5" />
          {current.label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value}>
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Lifecycle moves that make sense without reading the note first. */
const LIST_ACTIONS: readonly NoteAction[] = ['submit', 'archive', 'discard', 'restore'];

type Pending = { note: NoteListItemDTO; action: 'archive' | 'discard' | 'delete' };

export function NoteList({
  notes,
  loading,
  emptyMessage,
  selectedId,
  favorites,
  sync,
  folderNames,
  compact,
  onOpen,
  onToggleFavorite,
  onTransition,
  onDelete,
}: {
  notes: NoteListItemDTO[];
  loading: boolean;
  emptyMessage: string;
  selectedId: string | null;
  favorites: Set<string>;
  sync: Record<string, SyncStatus>;
  folderNames: Map<string, string>;
  /** Title and state only, for the notes inside a folder. */
  compact?: boolean;
  onOpen: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onTransition: (note: NoteListItemDTO, action: NoteAction) => void;
  onDelete: (note: NoteListItemDTO) => void;
}) {
  const [menu, setMenu] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);

  if (notes.length === 0) {
    if (loading) {
      return (
        <div className="space-y-4 p-3" aria-label="Cargando notas">
          {[0, 1, 2, 3, 4].map((row) => (
            <div key={row} className="space-y-1.5">
              <Skeleton className="h-3.5 w-2/3" />
              <Skeleton className="h-3 w-full" />
            </div>
          ))}
        </div>
      );
    }
    return <p className="px-4 py-8 text-center text-xs text-muted-foreground">{emptyMessage}</p>;
  }

  async function copyLink(title: string) {
    try {
      // Needs a secure context; over plain HTTP on the LAN it may be refused.
      await navigator.clipboard.writeText(`[[${title}]]`);
      toast.success('Wikilink copiado');
    } catch {
      toast.error(`No se pudo copiar. El enlace es [[${title}]]`);
    }
  }

  return (
    <>
      <ul>
        {notes.map((note) => {
          const state = sync[note.id];
          const broken = state === 'conflict' || state === 'error' || state === 'missing' || state === 'duplicate';
          const organization = [
            note.folderId && folderNames.get(note.folderId),
            note.category?.name,
            ...note.tags.map((tag) => `#${tag}`),
          ].filter(Boolean);

          return (
            <li
              key={note.id}
              className={cn(
                'group relative border-b border-border/60 transition-colors hover:bg-muted/50',
                note.id === selectedId && 'bg-muted/70 shadow-[inset_2px_0_0_hsl(var(--accent))]',
              )}
              onContextMenu={(event) => {
                event.preventDefault();
                setMenu(note.id);
              }}
            >
              <button
                type="button"
                onClick={() => onOpen(note.id)}
                aria-current={note.id === selectedId ? 'true' : undefined}
                className={cn(
                  'flex w-full flex-col gap-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  compact ? 'px-2 py-1' : 'px-3 py-2',
                )}
              >
                <span className="flex items-center gap-1 pr-6">
                  {compact && <StatusDot status={note.status} />}
                  {compact && <span className="sr-only">{NOTE_STATUS_LABELS[note.status]}</span>}
                  {compact && broken && (
                    <TriangleAlert className="size-3 shrink-0 text-destructive" aria-label="Problema de sincronización" />
                  )}
                  {favorites.has(note.id) && (
                    <Star className="size-3 shrink-0 fill-current text-accent" aria-label="Favorita" />
                  )}
                  <span className={cn('truncate', compact ? 'text-xs' : 'text-[13px] font-medium')}>
                    {note.title}
                  </span>
                </span>
                {!compact && note.excerpt && (
                  <span className="truncate text-xs text-muted-foreground">{note.excerpt}</span>
                )}
                {!compact && (
                <span className="flex min-w-0 items-center gap-2 text-[11px] text-muted-foreground">
                  <span className="inline-flex shrink-0 items-center gap-1">
                    <StatusDot status={note.status} />
                    {NOTE_STATUS_LABELS[note.status]}
                  </span>
                  <span className="inline-flex min-w-0 items-center gap-0.5">
                    {note.authorType === 'agent' ? (
                      <Bot className="size-3 shrink-0" aria-label="Agente" />
                    ) : (
                      <User className="size-3 shrink-0" aria-hidden />
                    )}
                    <span className="truncate">{note.authorName}</span>
                  </span>
                  <span className="ml-auto inline-flex shrink-0 items-center gap-1.5">
                    {state && state !== 'unlinked' && (
                      <span title={`Obsidian: ${SYNC_STATUS_LABELS[state]}`}>
                        {broken ? (
                          <TriangleAlert className="size-3 text-destructive" aria-hidden />
                        ) : (
                          <RefreshCw
                            className={cn('size-3', state === 'pending' && 'text-[hsl(var(--warning))]')}
                            aria-hidden
                          />
                        )}
                        <span className="sr-only">Obsidian: {SYNC_STATUS_LABELS[state]}</span>
                      </span>
                    )}
                    {formatTimestamp(note.updatedAt)}
                  </span>
                </span>
                )}
                {!compact && organization.length > 0 && (
                  <span className="truncate text-[11px] text-muted-foreground/80">
                    {organization.join(' · ')}
                  </span>
                )}
              </button>

              <DropdownMenu open={menu === note.id} onOpenChange={(open) => setMenu(open ? note.id : null)}>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="absolute right-1 top-0.5 size-6 text-muted-foreground focus-visible:opacity-100 data-[state=open]:opacity-100 md:opacity-0 md:group-hover:opacity-100"
                    aria-label={`Acciones de ${note.title}`}
                  >
                    <MoreHorizontal className="size-3.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuItem onSelect={() => onOpen(note.id)}>Abrir</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onToggleFavorite(note.id)}>
                    {favorites.has(note.id) ? 'Quitar de favoritas' : 'Añadir a favoritas'}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void copyLink(note.title)} className="gap-2">
                    <Link2 className="size-4" />
                    Copiar wikilink
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {actionsFor(note.status)
                    .filter((action) => LIST_ACTIONS.includes(action))
                    .map((action) => (
                      <DropdownMenuItem
                        key={action}
                        onSelect={() =>
                          action === 'archive' || action === 'discard'
                            ? setPending({ note, action })
                            : onTransition(note, action)
                        }
                      >
                        {NOTE_ACTION_LABELS[action]}
                      </DropdownMenuItem>
                    ))}
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onSelect={() => setPending({ note, action: 'delete' })}
                  >
                    Eliminar…
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          );
        })}
      </ul>

      <AlertDialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
        {pending && (
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {pending.action === 'delete' ? 'Eliminar' : NOTE_ACTION_LABELS[pending.action]} «
                {pending.note.title}»
              </AlertDialogTitle>
              <AlertDialogDescription>
                {pending.action === 'delete'
                  ? 'Se borrará la nota con su historial y comentarios. Los enlaces que apunten a ella quedarán sin destino.'
                  : 'Dejará de poder editarse hasta que la restaures.'}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                className={
                  pending.action === 'delete'
                    ? buttonVariants({ variant: 'destructive' })
                    : undefined
                }
                onClick={() =>
                  pending.action === 'delete'
                    ? onDelete(pending.note)
                    : onTransition(pending.note, pending.action)
                }
              >
                Confirmar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        )}
      </AlertDialog>
    </>
  );
}
