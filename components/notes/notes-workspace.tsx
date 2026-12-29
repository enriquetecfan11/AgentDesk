'use client';

import {
  Clock,
  FilePlus2,
  Inbox,
  Loader2,
  Search,
  Star,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';

import { NoteDetails, type MetadataPatch } from '@/components/notes/note-details';
import {
  draftKey,
  NoteEditor,
  readDraft,
  type DraftBase,
  type EditorMode,
} from '@/components/notes/note-editor';
import {
  AsidePanel,
  ExplorerButton,
  KnowledgeLayout,
  SourceSwitcher,
  useAsideState,
} from '@/components/notes/knowledge-layout';
import {
  CollectionMenu,
  FolderNotes,
  NewNoteMenu,
  QuickAccess,
} from '@/components/notes/note-explorer';
import { FilterMenu, filterParams, type Filters } from '@/components/notes/note-filters';
import { NoteImportDialog, type ImportSummary } from '@/components/notes/note-import-dialog';
import { NoteList, SortMenu } from '@/components/notes/note-list';
import { NoteSyncDialogs } from '@/components/notes/note-sync';
import { OrganizationDialog } from '@/components/notes/organization-dialog';
import { togglePanel } from '@/components/notes/panel';
import { ReviewBar } from '@/components/notes/review-bar';
import { Section } from '@/components/notes/section';
import { useNoteSync } from '@/components/notes/use-note-sync';
import { Button } from '@/components/ui/button';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useStored } from '@/hooks/use-stored';
import { api, type ApiError } from '@/lib/api-client';
import { NEW_NOTE_EVENT } from '@/lib/events';
import type { NoteAction } from '@/lib/notes/lifecycle';
import { normalizeTitle } from '@/lib/notes/wikilinks';
import type {
  AgentDTO,
  AgentGroupDTO,
  NoteAccessDTO,
  NoteDetailDTO,
  NoteListItemDTO,
  NoteOrganizationDTO,
  NoteOverviewDTO,
  NoteRef,
  ProjectDTO,
} from '@/lib/types';
import { cn } from '@/lib/utils';

type ListPage = { notes: NoteListItemDTO[]; total: number; nextOffset: number | null };
const PAGE = 100;
const MAX_TABS = 12;

/**
 * The knowledge hub: one explorer of folders and notes, the tabbed editor and,
 * on request, properties, activity and links.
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
  createOnOpen = false,
}: {
  initialPage: ListPage;
  initialOverview: NoteOverviewDTO;
  initialOrganization: NoteOrganizationDTO;
  projects: ProjectDTO[];
  agents: AgentDTO[];
  groups: AgentGroupDTO[];
  initialNoteId?: string;
  /** Arrived from «+ Crear»: start a blank note once. */
  createOnOpen?: boolean;
}) {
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
  // Narrow screens: without a note in the address, start on the explorer.
  const [explorerOpen, setExplorerOpen] = useState(!initialNoteId);
  const [asideOpen, setAsideOpen] = useAsideState();
  const [switching, setSwitching] = useState(false);
  const [focus, setFocus] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [ready, setReady] = useState(false);
  const [sort, setSort] = useStored('agentdesk:notes:sort', '');
  const [mode, setMode] = useStored<EditorMode>('agentdesk:notes:mode', 'preview');
  const [tabs, setTabs, tabsLoaded] = useStored<string[]>('agentdesk:notes:tabs', []);
  const [active, setActive, activeLoaded] = useStored<string | null>('agentdesk:notes:active', null);
  const splitAvailable = useMediaQuery('(min-width: 768px)');
  // Deleted here: a late autosave of theirs is dropped.
  const deleted = useRef(new Set<string>());
  const [exporting, setExporting] = useState(false);
  // The last state received of each note: what writes are based on.
  const known = useRef(new Map<string, NoteDetailDTO['note']>());
  // Writes run one at a time, so the editor never conflicts with itself.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const listRequest = useRef(0);
  // "Updated" only differs from the default while searching.
  const params = filterParams(filters, query, !query.trim() && sort === 'updated' ? '' : sort).toString();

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
      setOverview(await api.get<NoteOverviewDTO>('/api/notes/overview'));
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

    // After the writes still queued, so a note just left comes back saved.
    queue.current
      .then(() => api.get<NoteDetailDTO>(`/api/notes/${selectedId}`))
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
    setDirty(false);
    setExplorerOpen(false);
  }, []);

  // The worker, or an export decision, changed the note behind this screen.
  const reloadSynced = useCallback(() => {
    setAttempt((count) => count + 1);
    void refresh();
  }, [refresh]);

  // The one on screen may still be the previous selection.
  const shown = detail && detail.note.id === selectedId ? detail : null;
  const noteSync = useNoteSync(shown?.note ?? null, reloadSynced);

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
  const writeNote = useCallback(
    (
      id: string,
      request: (id: string, expectedRevision: number) => Promise<NoteDetailDTO>,
      /** Revision seen in the list, for a note that was never opened. */
      seen = 0,
    ) =>
      enqueue(async () => {
        try {
          apply(await request(id, Math.max(known.current.get(id)?.revision ?? 0, seen)));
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
      }),
    [enqueue, apply, refresh],
  );

  const write = useCallback(
    async (request: (id: string, expectedRevision: number) => Promise<NoteDetailDTO>) =>
      selectedId ? writeNote(selectedId, request) : false,
    [selectedId, writeNote],
  );

  const saveDraft = useCallback(
    (id: string, patch: { title: string; contentMd: string }, base: DraftBase) =>
      enqueue(async () => {
        if (deleted.current.has(id)) return false;
        const current = known.current.get(id);
        // Changes to anything but the text do not conflict with a draft.
        const expected =
          current && current.title === base.title && current.contentMd === base.contentMd
            ? current.revision
            : base.revision;
        const send = (expectedRevision: number) =>
          api.patch<NoteDetailDTO>(`/api/notes/${id}`, { ...patch, expectedRevision });
        const saved = (next: NoteDetailDTO) => {
          // The editor may be gone: drop the browser copy of what is now saved.
          const draft = readDraft(id);
          if (draft && draft.contentMd === patch.contentMd && draft.title.trim() === patch.title) {
            window.localStorage.removeItem(draftKey(id));
          }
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
    async (title?: string, template?: string, folderId?: string) => {
      try {
        const created = await api.post<NoteDetailDTO>('/api/notes', {
          title: (title ?? untitledName(overview.titles)).trim(),
          contentMd: '',
          template,
          // A note started while filtering lands where one is looking.
          folderId: folderId ?? filters.folderId,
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

  const closeTab = useCallback(
    (id: string) => {
      const index = tabs.indexOf(id);
      const rest = tabs.filter((tab) => tab !== id);
      setTabs(rest);
      if (id !== selectedId) return;

      const next = rest[Math.min(Math.max(index, 0), rest.length - 1)] ?? null;
      setSelectedId(next);
      setDirty(false);
      if (!next) setDetail(null);
    },
    [tabs, selectedId, setTabs],
  );

  const deleteNote = useCallback(
    async (id: string, seen = 0) => {
      try {
        await enqueue(async () => {
          const revision = Math.max(known.current.get(id)?.revision ?? 0, seen);
          await api.del(`/api/notes/${id}?expectedRevision=${revision}`);
          deleted.current.add(id);
        });
        window.localStorage.removeItem(draftKey(id));
        toast.success('Nota eliminada');
        closeTab(id);
        if (id === selectedId) setExplorerOpen(true);
        void refresh();
      } catch (error) {
        reportFailure(error);
        setAttempt((count) => count + 1);
      }
    },
    [selectedId, enqueue, closeTab, refresh],
  );

  const toggleFavorite = useCallback(
    async (id: string) => {
      const was = overview.favorites.includes(id);
      setOverview((current) => ({
        ...current,
        favorites: was
          ? current.favorites.filter((favorite) => favorite !== id)
          : [...current.favorites, id],
      }));
      try {
        if (was) await api.del(`/api/notes/${id}/favorite`);
        else await api.put(`/api/notes/${id}/favorite`, {});
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'No se pudo cambiar la favorita');
      }
      void refresh();
    },
    [overview.favorites, refresh],
  );

  const transitionFromList = useCallback(
    (item: NoteListItemDTO, action: NoteAction) => {
      // A decision is about the saved text, never about a draft.
      if (readDraft(item.id)) {
        toast.error('La nota tiene cambios sin guardar. Ábrela primero.');
        return;
      }
      void writeNote(
        item.id,
        (id, expectedRevision) =>
          api.post<NoteDetailDTO>(`/api/notes/${id}/transitions`, {
            action,
            comment: null,
            expectedRevision,
          }),
        item.revision,
      );
    },
    [writeNote],
  );

  // «+ Crear → Nota», from this screen or on the way to it.
  useEffect(() => {
    const onRequest = () => void createNote();
    window.addEventListener(NEW_NOTE_EVENT, onRequest);
    return () => window.removeEventListener(NEW_NOTE_EVENT, onRequest);
  }, [createNote]);

  const createdOnOpen = useRef(false);
  useEffect(() => {
    if (!ready || !createOnOpen || createdOnOpen.current) return;
    createdOnOpen.current = true;
    void createNote();
  }, [ready, createOnOpen, createNote]);

  // Reopen the note that was on screen last time, unless the address names one.
  useEffect(() => {
    if (ready || !tabsLoaded || !activeLoaded) return;
    if (!initialNoteId && active && overview.titles.some((note) => note.id === active)) {
      setSelectedId(active);
    }
    setReady(true);
    // Runs once, when the stored values arrive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabsLoaded, activeLoaded]);

  // The note on screen always has a tab, and the address names it.
  useEffect(() => {
    if (!ready) return;
    setActive(selectedId);
    window.history.replaceState(null, '', selectedId ? `/notes?note=${selectedId}` : '/notes');
    if (!selectedId) return;
    setTabs((current) =>
      current.includes(selectedId) ? current : [...current, selectedId].slice(-MAX_TABS),
    );
  }, [ready, selectedId, setActive, setTabs]);

  const openTabs = tabs.filter(
    (id) => id === selectedId || overview.titles.some((note) => note.id === id),
  );

  const shortcuts = useRef<(event: KeyboardEvent) => void>(() => {});
  shortcuts.current = (event) => {
    if (event.defaultPrevented) return;
    if (event.key === 'Escape' && focus) {
      // Escape belongs to whatever dialog or menu is open first.
      if (!document.querySelector('[role="dialog"],[role="alertdialog"],[role="menu"]')) {
        setFocus(false);
      }
      return;
    }

    const handled = () => event.preventDefault();
    // On a Mac, Ctrl keeps its text-editing meaning inside fields.
    const command = /Mac|iP(hone|ad)/.test(navigator.platform) ? event.metaKey : event.ctrlKey;

    // Ctrl+Alt: combinations that type nothing on Spanish keyboards.
    if (event.ctrlKey && event.altKey) {
      if (event.code === 'KeyN') {
        handled();
        void createNote();
      } else if (event.code === 'KeyW' && selectedId) {
        handled();
        closeTab(selectedId);
      } else if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
        const index = openTabs.indexOf(selectedId ?? '');
        const step = event.code === 'ArrowRight' ? 1 : -1;
        const next = openTabs[(index + step + openTabs.length) % openTabs.length];
        if (next) {
          handled();
          open(next);
        }
      } else if (event.code === 'KeyB') {
        handled();
        togglePanel('knowledge-explorer');
      } else if (event.code === 'KeyI') {
        handled();
        setAsideOpen(!asideOpen);
      }
      return;
    }

    if (!command || event.altKey) return;
    if (event.code === 'KeyO' && !event.shiftKey) {
      handled();
      setSwitching(true);
    } else if (event.code === 'Period') {
      handled();
      setFocus((current) => !current);
    } else if (event.code === 'KeyE') {
      handled();
      if (event.shiftKey) setMode('split');
      else setMode(mode === 'preview' ? 'edit' : 'preview');
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => shortcuts.current(event);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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

  const filtering = Boolean(query.trim()) || Object.values(filters).some(Boolean);
  const empty = Object.values(overview.counts).every((count) => count === 0);
  const folderNames = new Map(organization.folders.map((folder) => [folder.id, folder.path]));
  const favorites = new Set(overview.favorites);
  const titleById = new Map(overview.titles.map((note) => [note.id, note.title]));

  function select(next: Filters) {
    setFilters(next);
    setExplorerOpen(true);
  }

  function crumbs(folderId: string | null) {
    const chain: { label: string; onClick: () => void }[] = [];
    let folder = organization.folders.find((candidate) => candidate.id === folderId);
    while (folder && chain.length < 8) {
      const { id, name, parentId } = folder;
      chain.unshift({ label: name, onClick: () => select({ folderId: id }) });
      folder = organization.folders.find((candidate) => candidate.id === parentId);
    }
    return [{ label: 'Notas', onClick: () => select({}) }, ...chain];
  }

  const emptyMessage =
    filters.view === 'review'
      ? 'No hay nada esperando revisión.'
      : filters.collection === 'favorite' && !query
        ? 'Todavía no tienes favoritas. Márcalas con la estrella.'
        : filters.collection === 'recent' && !query
          ? 'Nada modificado en los últimos 7 días.'
          : filtering
            ? 'Ninguna nota coincide. Cambia o limpia los filtros.'
            : 'Todavía no hay notas.';

  const list = (notes: NoteListItemDTO[], compact = false) => (
    <NoteList
      notes={notes}
      compact={compact}
      loading={listState === 'loading'}
      emptyMessage={emptyMessage}
      selectedId={selectedId}
      favorites={favorites}
      sync={overview.sync}
      folderNames={folderNames}
      onOpen={open}
      onToggleFavorite={(id) => void toggleFavorite(id)}
      onTransition={transitionFromList}
      onDelete={(note) => void deleteNote(note.id, note.revision)}
    />
  );

  const more = page.nextOffset !== null && (
    <Button
      variant="ghost"
      size="sm"
      className="w-full text-xs"
      disabled={listState === 'loading'}
      onClick={() => void loadList(page.nextOffset!)}
    >
      Cargar más
    </Button>
  );
  // Notes in a folder are listed by their folder, so each appears once.
  const unfiled = page.notes.filter((note) => !note.folderId);
  const inbox = (overview.counts.pending_review ?? 0) + (overview.counts.in_review ?? 0);

  const explorer = (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <div className="space-y-1.5 px-2 pb-1.5 pt-1">
        <SourceSwitcher current="agentdesk" />
        <div className="flex items-center gap-1">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar notas…"
              aria-label="Buscar en título y contenido"
              className="h-8 pl-7 text-xs"
            />
          </div>
          <FilterMenu
            filters={filters}
            organization={organization}
            agents={agents}
            groups={groups}
            overview={overview}
            onChange={setFilters}
          />
          <NewNoteMenu
            organization={organization}
            onCreate={(template) => void createNote(undefined, template)}
          >
            <Button
              size="icon"
              className="size-8 shrink-0"
              aria-label="Nueva nota"
              title="Nueva nota (Ctrl Alt N)"
            >
              <FilePlus2 className="size-4" />
            </Button>
          </NewNoteMenu>
          <CollectionMenu
            exporting={exporting}
            onOrganize={() => {
              setExplorerOpen(false);
              setOrganizing(true);
            }}
            onImport={() => {
              setExplorerOpen(false);
              setImportOpen(true);
            }}
            onExport={() => void exportVault()}
          />
        </div>
        <div>
          <QuickAccess
            icon={Inbox}
            label="Bandeja de revisión"
            count={inbox}
            highlight={inbox > 0}
            active={filters.view === 'review'}
            onClick={() => select(filters.view === 'review' ? {} : { view: 'review' })}
          />
          <QuickAccess
            icon={Star}
            label="Favoritas"
            count={overview.favorites.length}
            active={filters.collection === 'favorite'}
            onClick={() =>
              select(filters.collection === 'favorite' ? {} : { collection: 'favorite' })
            }
          />
          <QuickAccess
            icon={Clock}
            label="Recientes"
            title="Modificadas en los últimos 7 días"
            count={overview.recent}
            active={filters.collection === 'recent'}
            onClick={() => select(filters.collection === 'recent' ? {} : { collection: 'recent' })}
          />
        </div>
      </div>

      <div className="flex items-center gap-1 border-y border-border px-1 py-0.5">
        <span role="status" className="flex items-center gap-1 pl-2 text-[11px] text-muted-foreground">
          {listState === 'loading' && <Loader2 className="size-3 animate-spin" aria-label="Cargando" />}
          {page.total === 1 ? '1 nota' : `${page.total} notas`}
        </span>
        {filtering && (
          <button
            type="button"
            className="rounded px-1 text-[11px] underline"
            onClick={() => {
              setFilters({});
              setQuery('');
            }}
          >
            Limpiar
          </button>
        )}
        <div className="ml-auto">
          <SortMenu sort={sort} searching={Boolean(query.trim())} onChange={setSort} />
        </div>
      </div>

      {listState === 'error' && (
        <div role="alert" className="border-b border-border px-3 py-2 text-xs text-destructive">
          No se pudo cargar la lista.{' '}
          <button type="button" className="underline" onClick={() => void loadList()}>
            Reintentar
          </button>
        </div>
      )}

      <nav aria-label="Explorador de notas" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {filtering ? (
          <>
            {list(page.notes)}
            {more}
          </>
        ) : (
          <div className="space-y-2 py-1">
            <div className="px-1">
              <FolderNotes
                folders={organization.folders}
                version={page}
                sort={sort === 'updated' ? '' : sort}
                renderNotes={(notes) => list(notes, true)}
                onCreateIn={(folderId) => void createNote(undefined, undefined, folderId)}
              />
            </div>
            <div className="px-1">
              <Section id="explorer-unfiled" title="Sin carpeta">
                {unfiled.length > 0 && list(unfiled, true)}
                {unfiled.length === 0 && page.nextOffset === null && (
                  <p className="px-2 text-[11px] text-muted-foreground">
                    {page.total === 0 ? emptyMessage : 'No hay notas sin carpeta.'}
                  </p>
                )}
                {more}
              </Section>
            </div>
          </div>
        )}
      </nav>
    </div>
  );

  return (
    <KnowledgeLayout
      explorer={explorer}
      explorerOpen={explorerOpen}
      onExplorerOpenChange={setExplorerOpen}
    >
      <section
        className={cn(
          'flex min-w-0 flex-1 flex-col',
          focus && 'fixed inset-0 z-40 bg-background animate-in fade-in-0',
        )}
        aria-label="Nota"
      >
        {!focus && openTabs.length > 0 && (
          <nav aria-label="Notas abiertas" className="shrink-0 border-b border-border bg-muted/30">
            <ul className="flex overflow-x-auto">
              {openTabs.map((id) => {
                const title =
                  titleById.get(id) ?? (detail?.note.id === id ? detail.note.title : 'Nota');
                const current = id === selectedId;

                return (
                  <li
                    key={id}
                    className={cn(
                      'group flex min-w-0 max-w-48 shrink-0 items-center gap-1 border-r border-border pr-1 transition-colors',
                      current
                        ? 'bg-background shadow-[inset_0_-2px_0_hsl(var(--accent))]'
                        : 'text-muted-foreground hover:bg-muted/60',
                    )}
                  >
                    <button
                      type="button"
                      aria-current={current ? 'page' : undefined}
                      onClick={() => open(id)}
                      onAuxClick={(event) => event.button === 1 && closeTab(id)}
                      className="min-w-0 truncate py-1.5 pl-3 text-xs"
                    >
                      {title}
                    </button>
                    {current && dirty && (
                      <span className="size-1.5 shrink-0 rounded-full bg-accent" title="Sin guardar" />
                    )}
                    <button
                      type="button"
                      onClick={() => closeTab(id)}
                      aria-label={`Cerrar ${title}`}
                      className="grid size-5 shrink-0 place-items-center rounded hover:bg-muted focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
                    >
                      <X className="size-3" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}

        {!shown && (
          <div className="px-2 pt-1 lg:hidden">
            <ExplorerButton onClick={() => setExplorerOpen(true)} />
          </div>
        )}

        {shown ? (
          <NoteEditor
            key={shown.note.id}
            detail={shown}
            noteIndex={noteIndex}
            breadcrumbs={crumbs(shown.note.folderId)}
            mode={mode}
            splitAvailable={splitAvailable}
            favorite={favorites.has(shown.note.id)}
            focus={focus}
            onModeChange={setMode}
            onToggleFocus={() => setFocus((current) => !current)}
            onToggleFavorite={() => void toggleFavorite(shown.note.id)}
            onDirtyChange={setDirty}
            onSaveDraft={(patch, base) => saveDraft(shown.note.id, patch, base)}
            onDelete={() => void deleteNote(shown.note.id)}
            onOpenNote={open}
            onCreateNote={(title) => void createNote(title)}
            reviewBar={
              <ReviewBar
                key={shown.note.id}
                detail={shown}
                dirty={dirty}
                controller={noteSync}
                onTransition={transitionSelected}
              />
            }
            asideOpen={asideOpen}
            onToggleAside={() => setAsideOpen(!asideOpen)}
            onShowExplorer={() => setExplorerOpen(true)}
          />
        ) : loading ? (
          <div className="space-y-3 p-6" aria-label="Cargando nota">
            <Skeleton className="h-7 w-1/2" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-5/6" />
          </div>
        ) : loadError ? (
          <div role="alert" className="grid flex-1 place-items-center px-6 text-center">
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

      {shown && !focus && (
        <AsidePanel open={asideOpen} onOpenChange={setAsideOpen}>
          <NoteDetails
            key={shown.note.id}
            detail={shown}
            organization={organization}
            projects={projects}
            controller={noteSync}
            onMetadata={changeMetadata}
            onAccessChange={changeAccess}
            onComment={commentSelected}
            onOpenNote={(id) => {
              // A sheet would cover the note it just opened.
              if (window.matchMedia('(max-width: 1023px)').matches) setAsideOpen(false);
              open(id);
            }}
            onCreateNote={(title) => void createNote(title)}
          />
        </AsidePanel>
      )}

      {shown && <NoteSyncDialogs key={shown.note.id} note={shown.note} controller={noteSync} />}

      <CommandDialog open={switching} onOpenChange={setSwitching}>
        <CommandInput placeholder="Abrir una nota…" />
        <CommandList>
          <CommandEmpty>Ninguna nota con ese título.</CommandEmpty>
          <CommandGroup heading="Notas">
            {switching &&
              overview.titles.map((note) => (
                <CommandItem
                  key={note.id}
                  value={`${note.title} ${note.id}`}
                  onSelect={() => {
                    setSwitching(false);
                    open(note.id);
                  }}
                >
                  <span className="truncate">{note.title}</span>
                </CommandItem>
              ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>

      <OrganizationDialog
        open={organizing}
        onOpenChange={setOrganizing}
        organization={organization}
        onChanged={reloadOrganization}
      />
      <NoteImportDialog open={importOpen} onOpenChange={setImportOpen} onImported={handleImported} />
    </KnowledgeLayout>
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
    <div className="grid flex-1 place-items-center px-6 py-16 text-center">
      <div className="max-w-sm space-y-3">
        <h2 className="text-base font-semibold tracking-tight">
          {hasNotes ? 'Elige una nota' : 'Notas'}
        </h2>
        <p className="text-sm text-muted-foreground">
          {hasNotes
            ? 'Selecciona una nota del explorador para leerla o editarla.'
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
