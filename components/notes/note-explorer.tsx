'use client';

import {
  ChevronRight,
  Download,
  FilePlus2,
  Folder,
  LayoutTemplate,
  MoreHorizontal,
  Plus,
  type LucideIcon,
  Settings2,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';

import { EmptyState, ErrorState, Loading } from '@/components/shared/states';
import { Section } from '@/components/notes/section';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useStored } from '@/hooks/use-stored';
import { api } from '@/lib/api-client';
import type { NoteFolderDTO, NoteListItemDTO, NoteOrganizationDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

export function NewNoteMenu({
  organization,
  onCreate,
  children,
}: {
  organization: NoteOrganizationDTO;
  onCreate: (templateId?: string) => void;
  /** The trigger button. */
  children: ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-56 overflow-y-auto">
        <DropdownMenuItem onSelect={() => onCreate()} className="gap-2">
          <FilePlus2 className="size-4" />
          Nota en blanco
        </DropdownMenuItem>
        {organization.templates.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
              Desde plantilla
            </DropdownMenuLabel>
            {organization.templates.map((template) => (
              <DropdownMenuItem
                key={template.id}
                onSelect={() => onCreate(template.id)}
                className="gap-2"
              >
                <LayoutTemplate className="size-4" />
                <span className="truncate">{template.name}</span>
              </DropdownMenuItem>
            ))}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** What is done to the whole collection rather than to one note. */
export function CollectionMenu({
  exporting,
  onOrganize,
  onImport,
  onExport,
}: {
  exporting: boolean;
  onOrganize: () => void;
  onImport: () => void;
  onExport: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-control shrink-0"
          aria-label="Organizar, importar y exportar"
          title="Organizar, importar y exportar"
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onSelect={onOrganize} className="gap-2">
          <Settings2 className="size-4" />
          Organizar
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onImport} className="gap-2">
          <Upload className="size-4" />
          Importar vault
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onExport} disabled={exporting} className="gap-2">
          <Download className="size-4" />
          {exporting ? 'Exportando…' : 'Exportar vault (ZIP)'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A collection one click away. */
export function QuickAccess({
  icon: Icon,
  label,
  title,
  count,
  highlight,
  active,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  title?: string;
  count: number;
  highlight?: boolean;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={active}
      onClick={onClick}
      className={cn(ROW, active && 'bg-muted font-medium')}
    >
      <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span
        className={cn(
          'text-2xs tabular-nums text-muted-foreground',
          highlight && 'rounded-full bg-accent px-1.5 text-accent-foreground',
        )}
      >
        {count}
      </span>
    </button>
  );
}

const ROW =
  'flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1 text-left text-xs transition-colors hover:bg-muted/60';

type Page = { notes: NoteListItemDTO[]; nextOffset: number | null };

/**
 * Folders with their own notes inside. A folder asks for its notes when it is
 * opened, and again when `version` says something changed.
 */
export function FolderNotes({
  folders,
  version,
  sort,
  renderNotes,
  onCreateIn,
}: {
  folders: NoteFolderDTO[];
  version: unknown;
  sort: string;
  renderNotes: (notes: NoteListItemDTO[]) => ReactNode;
  onCreateIn: (folderId: string) => void;
}) {
  const [opened, setOpened] = useStored<string[]>('agentdesk:notes:open-folders', []);

  const branch = (parentId: string | null, depth: number): ReactNode =>
    folders
      .filter((folder) => folder.parentId === parentId)
      .map((folder) => {
        const open = opened.includes(folder.id);

        return (
          <li key={folder.id}>
            <div className="group flex items-center" style={{ paddingLeft: depth * 12 }}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() =>
                  setOpened((current) =>
                    current.includes(folder.id)
                      ? current.filter((id) => id !== folder.id)
                      : [...current, folder.id],
                  )
                }
                className={ROW}
              >
                <ChevronRight
                  className={cn('size-3 shrink-0 transition-transform', open && 'rotate-90')}
                  aria-hidden
                />
                <Folder className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <span className="truncate">{folder.name}</span>
              </button>
              <Button
                variant="ghost"
                size="icon"
                className="size-6 shrink-0 text-muted-foreground focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
                onClick={() => onCreateIn(folder.id)}
                aria-label={`Nueva nota en ${folder.name}`}
                title="Nueva nota aquí"
              >
                <Plus className="size-3.5" />
              </Button>
            </div>
            {open && (
              <ul>
                {branch(folder.id, depth + 1)}
                <li style={{ paddingLeft: (depth + 1) * 12 }}>
                  <OwnNotes
                    folderId={folder.id}
                    version={version}
                    sort={sort}
                    renderNotes={renderNotes}
                  />
                </li>
              </ul>
            )}
          </li>
        );
      });

  return (
    <Section id="explorer-folders" title="Carpetas">
      {folders.length === 0 ? (
        <EmptyState variant="inline" className="px-1 text-2xs" title="Sin carpetas todavía." />
      ) : (
        <ul>{branch(null, 0)}</ul>
      )}
    </Section>
  );
}

function OwnNotes({
  folderId,
  version,
  sort,
  renderNotes,
}: {
  folderId: string;
  version: unknown;
  sort: string;
  renderNotes: (notes: NoteListItemDTO[]) => ReactNode;
}) {
  const [pages, setPages] = useState(1);
  const [data, setData] = useState<{ notes: NoteListItemDTO[]; more: boolean } | null>(null);
  const [failed, setFailed] = useState(false);

  // The server's folder filter includes subfolders, which list their own.
  const load = useCallback(async () => {
    const notes: NoteListItemDTO[] = [];
    let offset: number | null = 0;
    for (let page = 0; page < pages && offset !== null; page += 1) {
      const params = new URLSearchParams({ folderId, limit: '100', offset: String(offset) });
      if (sort) params.set('sort', sort);
      const next: Page = await api.get<Page>(`/api/notes?${params}`);
      notes.push(...next.notes.filter((note) => note.folderId === folderId));
      offset = next.nextOffset;
    }
    return { notes, more: offset !== null };
  }, [folderId, sort, pages]);

  useEffect(() => {
    let cancelled = false;
    load()
      .then((next) => {
        if (cancelled) return;
        setData(next);
        setFailed(false);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [load, version]);

  if (failed) {
    return <ErrorState variant="inline" className="px-2 text-2xs" message="No se pudieron cargar las notas." />;
  }
  if (!data) return <Loading className="px-2 text-2xs" />;

  return (
    <>
      {data.notes.length > 0 && renderNotes(data.notes)}
      {data.notes.length === 0 && !data.more && (
        <EmptyState variant="inline" className="px-2 py-0.5 text-2xs" title="Sin notas propias." />
      )}
      {data.more && (
        <Button
          variant="ghost"
          size="sm"
          className="h-6 w-full text-2xs"
          onClick={() => setPages(pages + 1)}
        >
          Buscar más en esta carpeta
        </Button>
      )}
    </>
  );
}
