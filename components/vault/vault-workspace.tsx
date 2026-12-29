'use client';

import {
  Bot,
  FilePlus2,
  FolderInput,
  FolderPlus,
  ListFilter,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { EmptyState, ErrorState, Loading } from '@/components/shared/states';
import {
  ExplorerButton,
  KnowledgeLayout,
  SourceSwitcher,
  useAsideState,
} from '@/components/notes/knowledge-layout';
import { togglePanel } from '@/components/notes/panel';
import { Section } from '@/components/notes/section';
import { runOperation } from '@/components/vault/operations';
import { VaultFile, type AgentRef } from '@/components/vault/vault-file';
import { VaultProposals } from '@/components/vault/vault-proposals';
import { VaultTree, type Folderish } from '@/components/vault/vault-tree';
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { formatTimestamp } from '@/lib/dates';
import { VAULT_LABELS, type VaultId } from '@/lib/obsidian/types';
import { cn } from '@/lib/utils';
import { parentDir } from '@/lib/vault/meta';
import type { VaultEntryDTO, VaultFileDTO, VaultVersionDTO } from '@/lib/vault/types';

type Deleted = { id: string; vault: VaultId; path: string; deletedAt: string };
type Tree = { entries: VaultEntryDTO[]; deleted: Deleted[]; pending: number };
type Result = VaultEntryDTO & { excerpt: string };
/** What the name dialog is asking for. */
type Asking =
  | { kind: 'note' | 'folder'; vault: VaultId; value: string }
  | { kind: 'move'; vault: VaultId; path: string; baseHash?: string; value: string };
type Removing = { vault: VaultId; path: string; baseHash?: string; folder: boolean };

const REFRESH_MS = 15_000;
const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Algo ha fallado');
const join = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);
const inTrash = (path: string) => path.startsWith('trash/');

/** The vaults in the knowledge layout: the files as they are on disk. */
export function VaultWorkspace({
  agents,
  initialFileId,
  initialVault,
  initialView,
}: {
  agents: AgentRef[];
  initialFileId: string | null;
  initialVault: VaultId;
  initialView: 'file' | 'proposals';
}) {
  const [tree, setTree] = useState<Tree | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState(initialFileId);
  const [file, setFile] = useState<VaultFileDTO | null>(null);
  const [view, setView] = useState(initialView);
  // The vault on screen. An open file decides it.
  const [vault, setVault] = useState(initialVault);
  const [folder, setFolder] = useState<Folderish>({ vault: initialVault, path: '' });
  const [scope, setScope] = useState<'current' | 'all'>('current');
  // Narrow screens: without something to show, start on the explorer.
  const [explorerOpen, setExplorerOpen] = useState(!initialFileId && initialView !== 'proposals');
  const [asideOpen, setAsideOpen] = useAsideState();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<{ files: Result[]; total: number } | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [removing, setRemoving] = useState<Removing | null>(null);
  const [busy, setBusy] = useState(false);
  const wanted = useRef(selectedId);
  wanted.current = selectedId;

  const loadTree = useCallback(async () => {
    try {
      setTree(await api.get<Tree>('/api/vault/tree'));
      setFailed(null);
    } catch (error) {
      setFailed(errorText(error));
    }
  }, []);

  const loadFile = useCallback(async () => {
    const id = wanted.current;
    if (!id) return setFile(null);
    try {
      const next = await api.get<VaultFileDTO>(`/api/vault/files/${id}`);
      if (wanted.current !== id) return;
      setFile(next);
      setVault(next.vault);
      setFolder((current) => (current.vault === next.vault ? current : { vault: next.vault, path: '' }));
    } catch {
      if (wanted.current === id) {
        setFile(null);
        setSelectedId(null);
      }
    }
  }, []);

  const refresh = useCallback(async () => {
    await Promise.all([loadTree(), loadFile()]);
  }, [loadTree, loadFile]);

  useEffect(() => {
    void loadTree();
    // The worker indexes outside changes on its own schedule.
    const timer = setInterval(() => document.visibilityState === 'visible' && void refresh(), REFRESH_MS);
    const focus = () => void refresh();
    window.addEventListener('focus', focus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', focus);
    };
  }, [loadTree, refresh]);

  useEffect(() => {
    void loadFile();
    window.history.replaceState(
      null,
      '',
      view === 'proposals'
        ? '/notes/vault?view=proposals'
        : selectedId
          ? `/notes/vault?file=${selectedId}`
          : `/notes/vault?vault=${vault}`,
    );
  }, [selectedId, view, vault, loadFile]);

  useEffect(() => {
    if (!query.trim()) return setResults(null);
    let cancelled = false;
    const timer = setTimeout(() => {
      const tag = query.trim().startsWith('#') ? query.trim().slice(1) : null;
      api
        .get<{ files: Result[]; total: number }>(
          `/api/vault/files?limit=100&${tag ? `tag=${encodeURIComponent(tag)}` : `q=${encodeURIComponent(query.trim())}`}${scope === 'current' ? `&vault=${vault}` : ''}`,
        )
        .then((data) => !cancelled && setResults(data))
        .catch((error) => !cancelled && toast.error(errorText(error)));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, scope, vault]);

  const open = useCallback((id: string) => {
    setView('file');
    setSelectedId(id);
    setExplorerOpen(false);
  }, []);

  function changeVault(next: VaultId) {
    setVault(next);
    setFolder({ vault: next, path: '' });
    setSelectedId(null);
    setView('file');
  }

  const shortcuts = useRef<(event: KeyboardEvent) => void>(() => {});
  shortcuts.current = (event) => {
    if (event.defaultPrevented || !event.ctrlKey || !event.altKey) return;
    if (event.code === 'KeyB') {
      event.preventDefault();
      togglePanel('knowledge-explorer');
    } else if (event.code === 'KeyI') {
      event.preventDefault();
      setAsideOpen(!asideOpen);
    }
  };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => shortcuts.current(event);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const openPath = useCallback(
    async (vault: VaultId, path: string) => {
      const next = await api.get<Tree>('/api/vault/tree');
      setTree(next);
      const found = next.entries.find((entry) => entry.vault === vault && entry.path === path);
      if (found && found.kind !== 'folder') open(found.id);
    },
    [open],
  );

  /** Runs one operation, reporting the worker's answer. */
  async function perform(work: () => Promise<void>, done: string) {
    setBusy(true);
    try {
      await work();
      toast.success(done);
      return true;
    } catch (error) {
      toast.error(errorText(error));
      return false;
    } finally {
      await refresh();
      setBusy(false);
    }
  }

  const create = async (vault: VaultId, path: string, content = '') => {
    if (await perform(() => runOperation({ op: 'create', vault, path, content }), 'Nota creada')) {
      await openPath(vault, path);
    }
  };

  async function submit() {
    if (!asking) return;
    const value = asking.value.trim().replace(/^\/+|\/+$/g, '');
    if (!value) return;
    setAsking(null);
    if (asking.kind === 'move') {
      const { vault, path, baseHash } = asking;
      const ok = await perform(
        () => runOperation({ op: 'move', vault, path, to: value, ...(baseHash ? { baseHash } : {}) }),
        'Movido',
      );
      if (ok && !file) setFolder({ vault, path: value });
    } else if (asking.kind === 'note') {
      await create(asking.vault, /\.md$/i.test(value) ? value : `${value}.md`);
    } else {
      await perform(() => runOperation({ op: 'mkdir', vault: asking.vault, path: value }), 'Carpeta creada');
    }
  }

  async function remove() {
    if (!removing) return;
    const { vault, path, baseHash } = removing;
    setRemoving(null);
    const ok = await perform(
      () => runOperation({ op: 'delete', vault, path, confirm: true, ...(baseHash ? { baseHash } : {}) }),
      inTrash(path) ? 'Eliminado definitivamente' : 'Movido a la papelera',
    );
    if (ok) {
      setSelectedId(null);
      setFolder({ vault, path: parentDir(path) });
    }
  }

  async function recover(item: Deleted) {
    try {
      const { versions } = await api.get<{ versions: VaultVersionDTO[] }>(`/api/vault/files/${item.id}/versions`);
      if (!versions[0]) throw new Error('No hay ninguna versión guardada');
      await create(item.vault, item.path, versions[0].content);
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  const deleted = tree?.deleted.filter((item) => item.vault === vault) ?? [];
  const newIn = (kind: 'note' | 'folder') => {
    setExplorerOpen(false);
    setAsking({ kind, vault: folder.vault, value: join(folder.path, '') });
  };

  const explorer = (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <div className="space-y-1.5 px-2 pb-1.5 pt-1">
        <SourceSwitcher current={vault} onVault={changeVault} />
        <div className="flex items-center gap-1">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar texto o #etiqueta…"
              aria-label="Buscar en los vaults"
              className="h-control pl-7 text-xs"
            />
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant={scope === 'all' ? 'secondary' : 'ghost'} size="icon" className="size-control shrink-0" aria-label="Filtros de búsqueda" title="Filtros de búsqueda">
                <ListFilter className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuRadioGroup value={scope} onValueChange={(next) => setScope(next as 'current' | 'all')}>
                <DropdownMenuRadioItem value="current">Buscar en este vault</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="all">Buscar en ambos vaults</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon" className="size-control shrink-0" aria-label="Nueva nota o carpeta" title="Nueva nota o carpeta">
                <Plus className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem className="gap-2" onSelect={() => newIn('note')}>
                <FilePlus2 className="size-4" /> Nota
              </DropdownMenuItem>
              <DropdownMenuItem className="gap-2" onSelect={() => newIn('folder')}>
                <FolderPlus className="size-4" /> Carpeta
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <Button
          size="sm"
          variant={view === 'proposals' ? 'secondary' : 'ghost'}
          className="h-control-sm w-full justify-start gap-2 px-2 text-xs"
          onClick={() => {
            setSelectedId(null);
            setView('proposals');
            setExplorerOpen(false);
          }}
        >
          <Bot className="size-3.5" /> Propuestas de agentes
          {tree && tree.pending > 0 && (
            <span className="ml-auto rounded-full bg-accent px-1.5 text-accent-foreground">{tree.pending}</span>
          )}
        </Button>
        {!selectedId && view === 'file' && folder.path && (
          <div className="flex items-center gap-1 text-2xs text-muted-foreground">
            <span className="min-w-0 flex-1 truncate" title={folder.path}>{folder.path}</span>
            <Button size="icon" variant="ghost" className="size-6" aria-label="Mover o renombrar carpeta" title="Mover o renombrar carpeta" onClick={() => setAsking({ kind: 'move', ...folder, value: folder.path })}>
              <FolderInput className="size-3.5" />
            </Button>
            <Button size="icon" variant="ghost" className="size-6 text-destructive" aria-label="Eliminar carpeta" title="Eliminar carpeta" onClick={() => setRemoving({ ...folder, folder: true })}>
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        )}
      </div>

      <nav aria-label="Explorador del vault" className={cn('min-h-0 flex-1 overflow-y-auto border-t border-border px-1 py-1', busy && 'pointer-events-none opacity-60')} aria-busy={busy}>
        {failed && <ErrorState variant="inline" className="px-2" message={failed} />}
        {!tree && !failed && <Loading className="px-2" />}
        {results ? (
          <>
            <p className="px-2 py-1 text-2xs text-muted-foreground">{results.total} resultados</p>
            <ul>
              {results.files.map((result) => (
                <li key={result.id}>
                  <button type="button" onClick={() => open(result.id)} className={cn('w-full rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted/60', selectedId === result.id && 'bg-muted')}>
                    <span className="block truncate font-medium">{result.title}</span>
                    <span className="block truncate text-2xs text-muted-foreground">{VAULT_LABELS[result.vault]} / {result.path}</span>
                    <span className="line-clamp-2 text-2xs text-muted-foreground">{result.excerpt}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          tree && (
            <>
              <VaultTree
                vault={vault}
                entries={tree.entries}
                selectedId={selectedId}
                folder={folder}
                onOpen={open}
                onFolder={(next) => {
                  setFolder(next);
                  setSelectedId(null);
                  setView('file');
                }}
              />
              {tree.entries.length === 0 && (
                <p className="px-2 pt-2 text-2xs text-muted-foreground">
                  Sin archivos todavía. Activa la integración en{' '}
                  <Link href="/settings/obsidian" className="underline">Ajustes → Obsidian</Link> con el worker en marcha.
                </p>
              )}
              {deleted.length > 0 && (
                <Section id="vault-deleted" title="Desaparecidos del disco" defaultOpen={false}>
                  <ul className="space-y-1">
                    {deleted.map((item) => (
                      <li key={item.id} className="flex items-center gap-1 text-2xs">
                        <span className="min-w-0 flex-1 truncate" title={`${item.path} · ${formatTimestamp(item.deletedAt)}`}>{item.path}</span>
                        <Button size="sm" variant="ghost" className="h-6 px-1 text-2xs" onClick={() => void recover(item)}>
                          Recuperar
                        </Button>
                      </li>
                    ))}
                  </ul>
                </Section>
              )}
            </>
          )
        )}
      </nav>
    </div>
  );

  const showFile = view === 'file' && file !== null && file.id === selectedId;

  return (
    <KnowledgeLayout explorer={explorer} explorerOpen={explorerOpen} onExplorerOpenChange={setExplorerOpen}>
      {showFile ? (
        <VaultFile
          key={file.id}
          file={file}
          agents={agents}
          asideOpen={asideOpen}
          onAsideChange={setAsideOpen}
          onShowExplorer={() => setExplorerOpen(true)}
          onOpen={open}
          onChanged={refresh}
          onCreate={(path, content) => create(file.vault, path, content)}
          onMove={() => setAsking({ kind: 'move', vault: file.vault, path: file.path, value: file.path, ...(file.kind === 'note' ? { baseHash: file.hash } : {}) })}
          onDelete={() => setRemoving({ vault: file.vault, path: file.path, folder: false, ...(file.kind === 'note' ? { baseHash: file.hash } : {}) })}
        />
      ) : (
        <section className="flex min-w-0 flex-1 flex-col">
          <div className="px-2 pt-1 lg:hidden">
            <ExplorerButton onClick={() => setExplorerOpen(true)} />
          </div>
          {view === 'proposals' ? (
            <VaultProposals onChanged={() => void loadTree()} />
          ) : selectedId ? (
            <Loading className="m-auto" />
          ) : (
            <EmptyState
              className="m-auto"
              title="Elige un archivo"
              description="Los cambios se escriben en el vault; Git sigue siendo cosa tuya."
            />
          )}
        </section>
      )}

      <Dialog open={asking !== null} onOpenChange={(next) => !next && setAsking(null)}>
        <DialogContent className="max-w-md">
          {asking && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
              className="space-y-3"
            >
              <DialogHeader>
                <DialogTitle>{asking.kind === 'note' ? 'Nueva nota' : asking.kind === 'folder' ? 'Nueva carpeta' : 'Mover o renombrar'}</DialogTitle>
                <DialogDescription>Ruta dentro del vault {VAULT_LABELS[asking.vault].toLowerCase()}. Los enlaces de otras notas no se reescriben.</DialogDescription>
              </DialogHeader>
              <Input autoFocus aria-label="Ruta" value={asking.value} onChange={(event) => setAsking({ ...asking, value: event.target.value })} />
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setAsking(null)}>Cancelar</Button>
                <Button type="submit">{asking.kind === 'move' ? 'Mover' : 'Crear'}</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={removing !== null} onOpenChange={(next) => !next && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {removing && inTrash(removing.path) ? '¿Eliminar definitivamente?' : `¿Mover ${removing?.folder ? 'la carpeta' : 'el archivo'} a la papelera?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              <code className="break-all">{removing?.path}</code>
              {removing && inTrash(removing.path)
                ? ' se borrará del disco. El texto de las notas queda en su historial.'
                : ' pasará a la carpeta trash/ del vault.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className={buttonVariants({ variant: 'destructive' })} onClick={() => void remove()}>Eliminar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </KnowledgeLayout>
  );
}
