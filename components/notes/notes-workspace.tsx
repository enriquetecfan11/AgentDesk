'use client';

import {
  Bot,
  Download,
  FilePlus2,
  Filter,
  Loader2,
  MoreHorizontal,
  Search,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';

import { NoteDetails, type MetadataPatch } from '@/components/notes/note-details';
import { draftKey, NoteEditor, type DraftBase } from '@/components/notes/note-editor';
import { filterParams, NoteFilters, type Filters } from '@/components/notes/note-filters';
import { NoteImportDialog, type ImportSummary } from '@/components/notes/note-import-dialog';
import { OrganizationDialog } from '@/components/notes/organization-dialog';
import { Panel, useWideScreen } from '@/components/notes/panel';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { api, type ApiError } from '@/lib/api-client';
import { formatTimestamp } from '@/lib/dates';
import { NOTE_STATUS_LABELS, type NoteAction } from '@/lib/notes/lifecycle';
import { normalizeTitle } from '@/lib/notes/wikilinks';
import type {
  AgentDTO,
  AgentGroupDTO,
  NoteAccessDTO,
  NoteDetailDTO,
  NoteListItemDTO,
  NoteOrganizationDTO,
  NoteRef,
  ProjectDTO,
} from '@/lib/types';
import { cn } from '@/lib/utils';

type ListPage = { notes: NoteListItemDTO[]; total: number; nextOffset: number | null };
type Overview = { counts: Record<string, number>; titles: NoteRef[] };

const PAGE = 100;

/**
 * The knowledge hub: filters, list, note and its details.
 *
 * Lists and counts are always asked to the server, so filtering and search see
 * the whole vault. Writes to a note run one at a time on the revision last
 * received for it.
 */
export function NotesWorkspace({
  initialPage,
  initialOverview,
  initialOrganization,
  projects,
  agents,
  groups,
  initialNoteId,
}: {
  initialPage: ListPage;
  initialOverview: Overview;
  initialOrganization: NoteOrganizationDTO;
  projects: ProjectDTO[];
  agents: AgentDTO[];
  groups: AgentGroupDTO[];
  initialNoteId?: string;
}) {
  const wide = useWideScreen();
  const [page, setPage] = useState(initialPage);
  const [overview, setOverview] = useState(initialOverview);
  const [organization, setOrganization] = useState(initialOrganization);
  const [filters, setFilters] = useState<Filters>({});
  const [query, setQuery] = useState('');
  const [listState, setListState] = useState<'ready' | 'loading' | 'error'>('ready');
  const [selectedId, setSelectedId] = useState<string | null>(
    initialNoteId ?? initialPage.notes[0]?.id ?? null,
  );
  const [detail, setDetail] = useState<NoteDetailDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [importOpen, setImportOpen] = useState(false);
  const [organizing, setOrganizing] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [pane, setPane] = useState<'list' | 'editor'>(initialNoteId ? 'editor' : 'list');
  // The last state received of each note: what writes are based on.
  const known = useRef(new Map<string, NoteDetailDTO['note']>());
  // Writes run one at a time, so the editor never conflicts with itself.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const listRequest = useRef(0);
  const params = filterParams(filters, query).toString();

  const loadList = useCallback(
    async (offset = 0) => {
      const request = ++listRequest.current;
      setListState('loading');
      try {
        const next = await api.get<ListPage>(
          `/api/notes?${params}${params ? '&' : ''}limit=${PAGE}&offset=${offset}`,
        );
        if (request !== listRequest.current) return;
        setPage((current) =>
          offset === 0 ? next : { ...next, notes: [...current.notes, ...next.notes] },
        );
        setListState('ready');
      } catch {
        if (request === listRequest.current) setListState('error');
      }
    },
    [params],
  );

  // The first page came with the document.
  const firstList = useRef(true);
  useEffect(() => {
    if (firstList.current) {
      firstList.current = false;
      return;
    }
    const timer = setTimeout(() => void loadList(), 250);
    return () => clearTimeout(timer);
  }, [loadList]);

  const loadOverview = useCallback(async () => {
    try {
      setOverview(await api.get<Overview>('/api/notes/overview'));
    } catch {
      // The counters stay as they were; the list reports its own failures.
    }
  }, []);

  const refresh = useCallback(async () => {
    await Promise.all([loadList(), loadOverview()]);
  }, [loadList, loadOverview]);

  const apply = useCallback((next: NoteDetailDTO) => {
    known.current.set(next.note.id, next.note);
    setDetail((current) => (current?.note.id === next.note.id ? next : current));
  }, []);

  // The detail of a note is always fetched fresh: backlinks depend on every
  // other note in the vault.
  useEffect(() => {
    setLoadError(null);
    if (!selectedId) {
      setDetail(null);
      return;
    }

    let cancelled = false;
    setLoading(true);

    api
      .get<NoteDetailDTO>(`/api/notes/${selectedId}`)
      .then((data) => {
        if (cancelled) return;
        known.current.set(data.note.id, data.note);
        setDetail(data);
      })
      .catch((error) => {
        if (cancelled) return;
        setDetail(null);
        setLoadError(error instanceof Error ? error.message : 'No se pudo abrir la nota');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedId, attempt]);

  const open = useCallback((id: string) => {
    setSelectedId(id);
    setPane('editor');
  }, []);

  // The worker, or an export decision, changed the note behind this screen.
  const reloadSynced = useCallback(() => {
    setAttempt((count) => count + 1);
    void refresh();
  }, [refresh]);

  const noteIndex = useMemo(() => {
    const index = new Map<string, NoteRef>();
    for (const note of overview.titles) {
      const key = normalizeTitle(note.title);
      if (key.length > 0 && !index.has(key)) index.set(key, note);
    }
    return index;
  }, [overview.titles]);

  const enqueue = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = queue.current.then(task);
    queue.current = run.catch(() => undefined);
    return run;
  }, []);

  const reportFailure = (error: unknown) =>
    toast.error(error instanceof Error ? error.message : 'No se pudo guardar la nota');

  /** A change that is not the text: state, metadata, access. */
  const write = useCallback(
    async (request: (id: string, expectedRevision: number) => Promise<NoteDetailDTO>) => {
      if (!selectedId) return false;
      const id = selectedId;

      return enqueue(async () => {
        try {
          apply(await request(id, known.current.get(id)?.revision ?? 0));
          void refresh();
          return true;
        } catch (error) {
          reportFailure(error);
          // Show what is there now, so the retry is made on it.
          if ((error as ApiError).status === 409) {
            await api
              .get<NoteDetailDTO>(`/api/notes/${id}`)
              .then(apply)
              .catch(() => undefined);
          }
          return false;
        }
      });
    },
    [selectedId, enqueue, apply, refresh],
  );

  const saveDraft = useCallback(
    (id: string, patch: { title: string; contentMd: string }, base: DraftBase) =>
      enqueue(async () => {
        const current = known.current.get(id);
        // Changes to anything but the text do not conflict with a draft.
        const expected =
          current && current.title === base.title && current.contentMd === base.contentMd
            ? current.revision
            : base.revision;
        const send = (expectedRevision: number) =>
          api.patch<NoteDetailDTO>(`/api/notes/${id}`, { ...patch, expectedRevision });
        const saved = (next: NoteDetailDTO) => {
          apply(next);
          void refresh();
          return true;
        };

        try {
          return saved(await send(expected));
        } catch (error) {
          if ((error as ApiError).status !== 409) {
            reportFailure(error);
            return false;
          }
          try {
            const fresh = await api.get<NoteDetailDTO>(`/api/notes/${id}`);
            apply(fresh);
            const { note } = fresh;
            const sameText = note.title === base.title && note.contentMd === base.contentMd;
            if (sameText && note.revision !== expected) return saved(await send(note.revision));
            // A real conflict shows itself in the editor; anything else is told.
            if (sameText) reportFailure(error);
          } catch (again) {
            reportFailure(again);
          }
          return false;
        }
      }),
    [enqueue, apply, refresh],
  );

  const transitionSelected = useCallback(
    (action: NoteAction, comment: string) =>
      write((id, expectedRevision) =>
        api.post<NoteDetailDTO>(`/api/notes/${id}/transitions`, {
          action,
          comment: comment || null,
          expectedRevision,
        }),
      ),
    [write],
  );

  const changeAccess = useCallback(
    (access: Omit<NoteAccessDTO, 'revision'>) =>
      write(async (id, expectedRevision) => {
        await api.put(`/api/notes/${id}/access`, { ...access, expectedRevision });
        return api.get<NoteDetailDTO>(`/api/notes/${id}`);
      }),
    [write],
  );

  const reloadOrganization = useCallback(async () => {
    setOrganization(await api.get<NoteOrganizationDTO>('/api/notes/organization'));
    void refresh();
    setAttempt((count) => count + 1);
  }, [refresh]);

  const changeMetadata = useCallback(
    async (patch: MetadataPatch) => {
      const ok = await write((id, expectedRevision) =>
        api.patch<NoteDetailDTO>(`/api/notes/${id}`, { ...patch, expectedRevision }),
      );
      // A tag may have been created on the way.
      if (ok && patch.tags) {
        api
          .get<NoteOrganizationDTO>('/api/notes/organization')
          .then(setOrganization)
          .catch(() => undefined);
      }
      return ok;
    },
    [write],
  );

  const commentSelected = useCallback(
    async (body: string) => {
      if (!detail) return false;
      const { id } = detail.note;

      return enqueue(async () => {
        try {
          apply(await api.post<NoteDetailDTO>(`/api/notes/${id}/reviews`, { body }));
          return true;
        } catch (error) {
          reportFailure(error);
          return false;
        }
      });
    },
    [detail, enqueue, apply],
  );

  const createNote = useCallback(
    async (title?: string, template?: string) => {
      try {
        const created = await api.post<NoteDetailDTO>('/api/notes', {
          title: (title ?? untitledName(overview.titles)).trim(),
          contentMd: '',
          template,
          // A note started while filtering lands where one is looking.
          folderId: filters.folderId,
          category: template ? undefined : filters.category,
        });

        known.current.set(created.note.id, created.note);
        open(created.note.id);
        void refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'No se pudo crear la nota');
      }
    },
    [overview.titles, filters.folderId, filters.category, open, refresh],
  );

  const deleteSelected = useCallback(async () => {
    if (!detail) return;
    const id = detail.note.id;

    try {
      await enqueue(() =>
        api.del(`/api/notes/${id}?expectedRevision=${known.current.get(id)?.revision ?? 0}`),
      );
      window.localStorage.removeItem(draftKey(id));
      toast.success('Nota eliminada');
      setSelectedId(page.notes.find((note) => note.id !== id)?.id ?? null);
      setDetail(null);
      setPane('list');
      void refresh();
    } catch (error) {
      reportFailure(error);
      setAttempt((count) => count + 1);
    }
  }, [detail, page.notes, enqueue, refresh]);

  async function exportVault() {
    setExporting(true);
    try {
      const response = await fetch('/api/notes/export');
      if (!response.ok) throw new Error('No se pudo exportar');

      const count = response.headers.get('X-Note-Count') ?? '0';
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = url;
      link.download = `agentdesk-notas-${new Date().toISOString().slice(0, 10)}.zip`;
      link.click();

      URL.revokeObjectURL(url);
      toast.success(`${count} ${count === '1' ? 'nota exportada' : 'notas exportadas'}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo exportar');
    } finally {
      setExporting(false);
    }
  }

  function handleImported(summary: ImportSummary) {
    const parts = [`${summary.created} nuevas`, `${summary.updated} actualizadas`];
    if (summary.skipped > 0) parts.push(`${summary.skipped} omitidas`);
    toast.success(`Importación terminada: ${parts.join(', ')}`);
    void refresh();
    setAttempt((count) => count + 1);
  }

  const filtering = params.length > 0;
  const empty = Object.values(overview.counts).every((count) => count === 0);
  const folderNames = new Map(organization.folders.map((folder) => [folder.id, folder.path]));
  // The one on screen may still be the previous selection.
  const shown = detail && detail.note.id === selectedId ? detail : null;

  return (
    <div className="flex h-full">
      <Panel
        id="note-filters"
        label="filtros"
        side="left"
        initialWidth={208}
        min={170}
        max={340}
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
      >
        <NoteFilters
          filters={filters}
          counts={overview.counts}
          organization={organization}
          agents={agents}
          groups={groups}
          onChange={setFilters}
          onOrganize={() => {
            setFiltersOpen(false);
            setOrganizing(true);
          }}
        />
      </Panel>

      <ListColumn hidden={pane === 'editor'}>
        <div className="flex items-center gap-1.5 border-b border-border px-2 py-2">
          {!wide && (
            <Button
              variant="ghost"
              size="icon"
              className="size-9 shrink-0"
              onClick={() => setFiltersOpen(true)}
              aria-label="Filtros"
              title="Filtros"
            >
              <Filter className="size-4" />
            </Button>
          )}
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar notas…"
              aria-label="Buscar notas"
              className="h-9 pl-7 text-xs"
            />
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon" className="size-9 shrink-0" aria-label="Nueva nota" title="Nueva nota">
                <FilePlus2 className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-80 w-52 overflow-y-auto">
              <DropdownMenuItem onSelect={() => void createNote()}>Nota en blanco</DropdownMenuItem>
              {organization.templates.map((template) => (
                <DropdownMenuItem
                  key={template.id}
                  onSelect={() => void createNote(undefined, template.id)}
                >
                  Plantilla: {template.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-9 shrink-0 text-muted-foreground"
                aria-label="Más acciones del vault"
                title="Más acciones"
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onSelect={() => setImportOpen(true)}>
                <Upload className="mr-2 size-4" />
                Importar vault
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={exporting}
                onSelect={() => void exportVault()}
              >
                {exporting ? (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                ) : (
                  <Download className="mr-2 size-4" />
                )}
                Exportar vault
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div
          role="status"
          className="flex items-center justify-between border-b border-border px-3 py-1 text-[11px] text-muted-foreground"
        >
          <span>{page.total === 1 ? '1 nota' : `${page.total} notas`}</span>
          {listState === 'loading' && <Loader2 className="size-3 animate-spin" aria-label="Cargando" />}
        </div>

        {listState === 'error' && (
          <div role="alert" className="border-b border-border px-3 py-2 text-xs text-destructive">
            No se pudo cargar la lista.{' '}
            <button type="button" className="underline" onClick={() => void loadList()}>
              Reintentar
            </button>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {page.notes.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-muted-foreground">
              {listState === 'loading'
                ? 'Cargando…'
                : filtering
                  ? filters.view === 'review'
                    ? 'No hay nada esperando revisión.'
                    : 'Ninguna nota coincide. Cambia o limpia los filtros.'
                  : 'Todavía no hay notas.'}
            </p>
          ) : (
            <ul>
              {page.notes.map((note) => (
                <li key={note.id}>
                  <button
                    type="button"
                    onClick={() => open(note.id)}
                    aria-current={note.id === selectedId}
                    className={cn(
                      'flex w-full flex-col gap-0.5 border-b border-border/60 px-3 py-2 text-left',
                      'hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                      note.id === selectedId &&
                        'bg-muted/60 shadow-[inset_2px_0_0_hsl(var(--primary))]',
                    )}
                  >
                    <span className="truncate text-sm font-medium">{note.title}</span>
                    {note.excerpt && (
                      <span className="truncate text-xs text-muted-foreground">{note.excerpt}</span>
                    )}
                    <span className="flex items-center gap-2 text-[11px] text-muted-foreground">
                      <span className="inline-flex min-w-0 items-center gap-0.5">
                        {note.authorType === 'agent' && <Bot className="size-3 shrink-0" aria-hidden />}
                        <span className="truncate">{note.authorName}</span>
                      </span>
                      <span className="shrink-0">{NOTE_STATUS_LABELS[note.status]}</span>
                      <span className="shrink-0">v{note.version}</span>
                      <span className="shrink-0">{formatTimestamp(note.updatedAt)}</span>
                    </span>
                    {(note.category || note.folderId || note.tags.length > 0) && (
                      <span className="truncate text-[11px] text-muted-foreground">
                        {[
                          note.folderId && folderNames.get(note.folderId),
                          note.category?.name,
                          ...note.tags.map((tag) => `#${tag}`),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {page.nextOffset !== null && (
            <Button
              variant="ghost"
              size="sm"
              className="w-full text-xs"
              disabled={listState === 'loading'}
              onClick={() => void loadList(page.nextOffset!)}
            >
              Cargar más
            </Button>
          )}
        </div>
      </ListColumn>

      <section
        className={cn('min-w-0 flex-1', pane === 'list' && 'hidden sm:block')}
        aria-label="Nota"
      >
        {shown ? (
          <NoteEditor
            key={shown.note.id}
            detail={shown}
            noteIndex={noteIndex}
            onSaveDraft={(patch, base) => saveDraft(shown.note.id, patch, base)}
            onDelete={() => void deleteSelected()}
            onOpenNote={open}
            onCreateNote={(title) => void createNote(title)}
            onBack={() => setPane('list')}
            onTransition={transitionSelected}
            onShowDetails={wide ? undefined : () => setDetailsOpen(true)}
          />
        ) : loading ? (
          <div className="space-y-3 p-4" aria-label="Cargando nota">
            <Skeleton className="h-7 w-1/2" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-5/6" />
          </div>
        ) : loadError ? (
          <div role="alert" className="grid h-full place-items-center px-6 text-center">
            <div className="space-y-2">
              <p className="text-sm text-destructive">{loadError}</p>
              <Button size="sm" variant="outline" onClick={() => setAttempt((count) => count + 1)}>
                Reintentar
              </Button>
            </div>
          </div>
        ) : (
          <EmptyPane
            hasNotes={!empty}
            onCreate={() => void createNote()}
            onImport={() => setImportOpen(true)}
          />
        )}
      </section>

      {shown && (
        <Panel
          id="note-details"
          label="detalles"
          side="right"
          initialWidth={280}
          min={230}
          max={440}
          open={detailsOpen}
          onOpenChange={setDetailsOpen}
        >
          <NoteDetails
            key={shown.note.id}
            detail={shown}
            organization={organization}
            projects={projects}
            onMetadata={changeMetadata}
            onSynced={reloadSynced}
            onAccessChange={changeAccess}
            onComment={commentSelected}
            onOpenNote={(id) => {
              setDetailsOpen(false);
              open(id);
            }}
            onCreateNote={(title) => void createNote(title)}
          />
        </Panel>
      )}

      <OrganizationDialog
        open={organizing}
        onOpenChange={setOrganizing}
        organization={organization}
        onChanged={reloadOrganization}
      />
      <NoteImportDialog open={importOpen} onOpenChange={setImportOpen} onImported={handleImported} />
    </div>
  );
}

/** The list: a resizable, foldable column, full width on a phone. */
function ListColumn({ hidden, children }: { hidden: boolean; children: React.ReactNode }) {
  const wide = useWideScreen();

  if (wide) {
    return (
      <Panel
        id="note-list"
        label="lista"
        side="left"
        initialWidth={300}
        open={false}
        onOpenChange={() => undefined}
      >
        {children}
      </Panel>
    );
  }

  return (
    <aside
      className={cn(
        'flex w-full min-w-0 flex-col overflow-hidden border-r border-border sm:w-72 sm:shrink-0',
        hidden && 'hidden sm:flex',
      )}
    >
      {children}
    </aside>
  );
}

function EmptyPane({
  hasNotes,
  onCreate,
  onImport,
}: {
  hasNotes: boolean;
  onCreate: () => void;
  onImport: () => void;
}) {
  return (
    <div className="grid h-full place-items-center px-6 py-16 text-center">
      <div className="max-w-sm space-y-3">
        <h2 className="text-base font-semibold tracking-tight">
          {hasNotes ? 'Elige una nota' : 'Notas'}
        </h2>
        <p className="text-sm text-muted-foreground">
          {hasNotes
            ? 'Selecciona una nota de la lista para leerla o editarla.'
            : 'Markdown con enlaces [[entre notas]] y backlinks. Empieza en blanco, desde una plantilla o importa un vault.'}
        </p>
        <div className="flex items-center justify-center gap-2">
          <Button size="sm" onClick={onCreate}>
            <FilePlus2 className="mr-1.5 size-4" />
            Nueva nota
          </Button>
          <Button size="sm" variant="outline" onClick={onImport}>
            <Upload className="mr-1.5 size-4" />
            Importar
          </Button>
        </div>
      </div>
    </div>
  );
}

/** The next free "Nueva nota N". */
function untitledName(notes: NoteRef[]): string {
  const taken = new Set(notes.map((note) => normalizeTitle(note.title)));
  if (!taken.has(normalizeTitle('Nueva nota'))) return 'Nueva nota';

  for (let index = 2; index < 500; index += 1) {
    const candidate = `Nueva nota ${index}`;
    if (!taken.has(normalizeTitle(candidate))) return candidate;
  }

  return `Nueva nota ${Date.now()}`;
}
