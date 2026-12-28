'use client';

import { ArrowLeft, Bot, FilePlus2, FolderInput, FolderPlus, Search, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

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
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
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

/** The explorer of both vaults: the files as they are on disk. */
export function VaultWorkspace({
  agents,
  initialFileId,
  initialView,
}: {
  agents: AgentRef[];
  initialFileId: string | null;
  initialView: 'file' | 'proposals';
}) {
  const [tree, setTree] = useState<Tree | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState(initialFileId);
  const [file, setFile] = useState<VaultFileDTO | null>(null);
  const [view, setView] = useState(initialView);
  const [folder, setFolder] = useState<Folderish>({ vault: 'main', path: '' });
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
      if (wanted.current === id) setFile(next);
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
      view === 'proposals' ? '/notes/vault?view=proposals' : selectedId ? `/notes/vault?file=${selectedId}` : '/notes/vault',
    );
  }, [selectedId, view, loadFile]);

  useEffect(() => {
    if (!query.trim()) return setResults(null);
    let cancelled = false;
    const timer = setTimeout(() => {
      const tag = query.trim().startsWith('#') ? query.trim().slice(1) : null;
      api
        .get<{ files: Result[]; total: number }>(
          `/api/vault/files?limit=100&${tag ? `tag=${encodeURIComponent(tag)}` : `q=${encodeURIComponent(query.trim())}`}`,
        )
        .then((data) => !cancelled && setResults(data))
        .catch((error) => !cancelled && toast.error(errorText(error)));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const open = useCallback((id: string) => {
    setView('file');
    setSelectedId(id);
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

  const showMain = view === 'proposals' || selectedId !== null;

  return (
    <div className="flex h-full min-h-0">
      <aside
        aria-label="Explorador de vaults"
        className={cn('w-full min-w-0 flex-col border-r border-border md:flex md:w-72 md:shrink-0', showMain ? 'hidden' : 'flex')}
      >
        <div className="space-y-2 p-2">
          <Link href="/notes" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-3.5" /> Notas
          </Link>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar texto o #etiqueta…"
              aria-label="Buscar en los vaults"
              className="h-8 pl-7 text-xs"
            />
          </div>
          <div className="flex gap-1">
            <Button size="sm" className="h-7 flex-1 gap-1 text-xs" onClick={() => setAsking({ kind: 'note', vault: folder.vault, value: join(folder.path, '') })}>
              <FilePlus2 className="size-3.5" /> Nota
            </Button>
            <Button size="sm" variant="outline" className="h-7 flex-1 gap-1 text-xs" onClick={() => setAsking({ kind: 'folder', vault: folder.vault, value: join(folder.path, '') })}>
              <FolderPlus className="size-3.5" /> Carpeta
            </Button>
          </div>
          <Button
            size="sm"
            variant={view === 'proposals' ? 'secondary' : 'ghost'}
            className="h-7 w-full justify-start gap-1 text-xs"
            onClick={() => {
              setSelectedId(null);
              setView('proposals');
            }}
          >
            <Bot className="size-3.5" /> Propuestas de agentes
            {tree && tree.pending > 0 && (
              <span className="ml-auto rounded-full bg-accent px-1.5 text-accent-foreground">{tree.pending}</span>
            )}
          </Button>
          {!selectedId && view === 'file' && folder.path && (
            <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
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

        <div className={cn('min-h-0 flex-1 overflow-y-auto px-1 pb-3', busy && 'pointer-events-none opacity-60')} aria-busy={busy}>
          {failed && <p role="alert" className="px-2 text-xs text-destructive">{failed}</p>}
          {!tree && !failed && <p className="px-2 text-xs text-muted-foreground">Cargando…</p>}
          {results ? (
            <>
              <p className="px-2 py-1 text-[11px] text-muted-foreground">{results.total} resultados</p>
              <ul>
                {results.files.map((result) => (
                  <li key={result.id}>
                    <button type="button" onClick={() => open(result.id)} className={cn('w-full rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted/60', selectedId === result.id && 'bg-muted')}>
                      <span className="block truncate font-medium">{result.title}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">{VAULT_LABELS[result.vault]} / {result.path}</span>
                      <span className="line-clamp-2 text-[11px] text-muted-foreground">{result.excerpt}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            tree && (
              <>
                <VaultTree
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
                  <p className="px-2 pt-2 text-[11px] text-muted-foreground">
                    Sin archivos todavía. Activa la integración en{' '}
                    <Link href="/settings" className="underline">Ajustes → Obsidian</Link> con el worker en marcha.
                  </p>
                )}
                {tree.deleted.length > 0 && (
                  <Section id="vault-deleted" title="Desaparecidos del disco" defaultOpen={false}>
                    <ul className="space-y-1">
                      {tree.deleted.map((item) => (
                        <li key={item.id} className="flex items-center gap-1 text-[11px]">
                          <span className="min-w-0 flex-1 truncate" title={`${item.path} · ${formatTimestamp(item.deletedAt)}`}>{item.path}</span>
                          <Button size="sm" variant="ghost" className="h-6 px-1 text-[11px]" onClick={() => void recover(item)}>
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
        </div>
      </aside>

      <section className={cn('min-w-0 flex-1 flex-col md:flex', showMain ? 'flex' : 'hidden')}>
        {showMain && (
          <Button variant="ghost" size="sm" className="m-1 self-start text-xs md:hidden" onClick={() => { setSelectedId(null); setView('file'); }}>
            <ArrowLeft className="size-3.5" /> Archivos
          </Button>
        )}
        {view === 'proposals' ? (
          <VaultProposals onChanged={() => void loadTree()} />
        ) : file && file.id === selectedId ? (
          <VaultFile
            key={file.id}
            file={file}
            agents={agents}
            onOpen={open}
            onChanged={refresh}
            onCreate={(path, content) => create(file.vault, path, content)}
            onMove={() => setAsking({ kind: 'move', vault: file.vault, path: file.path, value: file.path, ...(file.kind === 'note' ? { baseHash: file.hash } : {}) })}
            onDelete={() => setRemoving({ vault: file.vault, path: file.path, folder: false, ...(file.kind === 'note' ? { baseHash: file.hash } : {}) })}
          />
        ) : (
          <p className="m-auto max-w-sm px-4 text-center text-sm text-muted-foreground">
            {selectedId ? 'Cargando…' : 'Elige un archivo. Los cambios se escriben en el vault; Git sigue siendo cosa tuya.'}
          </p>
        )}
      </section>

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
            <AlertDialogAction onClick={() => void remove()}>Eliminar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
