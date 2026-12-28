'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { ConfirmButton } from '@/components/notes/confirm-button';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { formatTimestamp } from '@/lib/dates';
import {
  SYNC_STATUS_LABELS,
  VAULT_LABELS,
  type NoteSyncDTO,
  type VaultId,
} from '@/lib/obsidian/types';
import type { NoteDTO } from '@/lib/types';

const POLL_MS = 2500;

const fail = (error: unknown) =>
  toast.error(error instanceof Error ? error.message : 'No se pudo completar');

/** The Obsidian side of the open note. */
export function NoteSync({ note, onChanged }: { note: NoteDTO; onChanged: () => void }) {
  const [sync, setSync] = useState<NoteSyncDTO | null>(null);
  const [dialog, setDialog] = useState<VaultId | 'link' | 'compare' | null>(null);
  const url = `/api/notes/${note.id}/obsidian`;
  const waiting = useRef(false);

  const load = useCallback(async () => {
    try {
      setSync(await api.get<NoteSyncDTO>(url));
    } catch {
      // The section stays as it was.
    }
  }, [url]);

  useEffect(() => void load(), [load, note.revision]);

  const pending = sync?.jobs.some((job) => job.status === 'queued' || job.status === 'running');

  useEffect(() => {
    if (pending) {
      waiting.current = true;
      const timer = setInterval(() => void load(), POLL_MS);
      return () => clearInterval(timer);
    }
    if (waiting.current) {
      waiting.current = false;
      onChanged();
    }
  }, [pending, load, onChanged]);

  async function send(body: Record<string, unknown>) {
    try {
      await api.post(url, body);
      setDialog(null);
      // An export may have approved or discarded the note.
      if (body.action === 'export') onChanged();
      await load();
    } catch (error) {
      fail(error);
    }
  }

  async function unlink() {
    try {
      await api.del(url);
      await load();
    } catch (error) {
      fail(error);
    }
  }

  if (!sync) return <p className="text-xs text-muted-foreground">Cargando…</p>;
  if (!sync.enabled && !sync.link) {
    return (
      <p className="text-xs text-muted-foreground">Integración desactivada (se activa en Ajustes).</p>
    );
  }

  const { link } = sync;
  const last = sync.jobs[0];
  const canExport = note.status !== 'archived';

  return (
    <div className="space-y-2 text-xs">
      <p role="status" className="font-medium">
        {pending ? 'En cola…' : SYNC_STATUS_LABELS[sync.status]}
      </p>
      {link && (
        <p className="break-all text-muted-foreground">
          {VAULT_LABELS[link.vault]} · {link.path}
          {link.syncedAt && ` · v${link.syncedVersion}, ${formatTimestamp(link.syncedAt)}`}
        </p>
      )}
      {link?.syncedHash && (
        <details>
          <summary className="cursor-pointer text-muted-foreground">Detalles técnicos</summary>
          <p className="mt-1 break-all font-mono text-[11px] text-muted-foreground">
            SHA-256 {link.syncedHash}
          </p>
        </details>
      )}
      {link?.message && <p className="text-amber-600 dark:text-amber-500">{link.message}</p>}
      {last?.status === 'failed' && <p className="text-destructive">{last.error}</p>}
      {pending && !sync.workerOnline && (
        <p className="text-amber-600 dark:text-amber-500">El worker no responde.</p>
      )}

      {sync.enabled && (
        <div className="flex flex-wrap gap-1">
          {canExport && note.status !== 'discarded' && (
            <Button size="sm" variant="outline" onClick={() => setDialog('main')}>
              {note.status === 'approved' ? 'Exportar' : 'Aprobar y exportar'}
            </Button>
          )}
          {canExport && note.status !== 'approved' && (
            <Button size="sm" variant="outline" onClick={() => setDialog('discarded')}>
              {note.status === 'discarded' ? 'Exportar a descartes' : 'Descartar y exportar'}
            </Button>
          )}
          {link ? (
            <>
              <Button size="sm" variant="ghost" onClick={() => void send({ action: 'sync' })}>
                Sincronizar
              </Button>
              {link.externalHash && (
                <Button size="sm" onClick={() => setDialog('compare')}>
                  Resolver conflicto
                </Button>
              )}
              <ConfirmButton
                title="¿Desvincular la nota?"
                description="El archivo se queda donde está, sin cambios. La nota deja de sincronizarse."
                action="Desvincular"
                onConfirm={() => void unlink()}
              >
                <Button size="sm" variant="ghost">
                  Desvincular
                </Button>
              </ConfirmButton>
            </>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setDialog('link')}>
              Vincular archivo
            </Button>
          )}
        </div>
      )}

      {sync.log.length > 0 && (
        <details>
          <summary className="cursor-pointer text-muted-foreground">Historial</summary>
          <ul className="mt-1 space-y-1">
            {sync.log.map((entry) => (
              <li key={entry.id} className={entry.level === 'error' ? 'text-destructive' : ''}>
                {formatTimestamp(entry.createdAt)} · {entry.message}
              </li>
            ))}
          </ul>
        </details>
      )}

      {(dialog === 'main' || dialog === 'discarded') && (
        <ExportDialog
          vault={dialog}
          note={note}
          sync={sync}
          onClose={() => setDialog(null)}
          onConfirm={(path, move) =>
            void send({
              action: 'export',
              vault: dialog,
              path,
              move,
              expectedRevision: note.revision,
            })
          }
        />
      )}
      {dialog === 'link' && (
        <LinkDialog
          noteId={note.id}
          onClose={() => setDialog(null)}
          onPick={(vault, path) => void send({ action: 'link', vault, path })}
        />
      )}
      {dialog === 'compare' && link?.externalHash && (
        <Dialog open onOpenChange={() => setDialog(null)}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
            <DialogHeader>
              <DialogTitle>Resolver conflicto</DialogTitle>
              <DialogDescription>
                Elige qué texto se conserva. El otro sigue en el historial de versiones (el de
                AgentDesk) o se sobrescribe (el del archivo).
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-3 md:grid-cols-2">
              <Version title={`AgentDesk · v${note.version}`} text={note.contentMd} />
              <Version title="Archivo del vault" text={link.externalContent ?? ''} />
            </div>
            <DialogFooter>
              {(['agentdesk', 'file'] as const).map((keep) => (
                <Button
                  key={keep}
                  variant="outline"
                  onClick={() =>
                    void send({
                      action: 'resolve',
                      keep,
                      expectedRevision: note.revision,
                      externalHash: link.externalHash,
                    })
                  }
                >
                  {keep === 'agentdesk' ? 'Conservar AgentDesk' : 'Conservar el archivo'}
                </Button>
              ))}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function Version({ title, text }: { title: string; text: string }) {
  return (
    <div className="min-w-0 space-y-1">
      <p className="text-xs font-medium">{title}</p>
      <pre className="max-h-[50vh] overflow-auto whitespace-pre-wrap break-words rounded-md border border-border p-2 text-xs">
        {text}
      </pre>
    </div>
  );
}

function ExportDialog({
  vault,
  note,
  sync,
  onClose,
  onConfirm,
}: {
  vault: VaultId;
  note: NoteDTO;
  sync: NoteSyncDTO;
  onClose: () => void;
  onConfirm: (path: string, move: boolean) => void;
}) {
  const [path, setPath] = useState(sync.suggestions[vault]);
  const moves = sync.link !== null && (sync.link.vault !== vault || sync.link.path !== path);
  const decision =
    vault === 'main'
      ? note.status === 'approved'
        ? null
        : `Se aprobará la v${note.version}.`
      : note.status === 'discarded'
        ? null
        : 'La nota quedará descartada.';

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Exportar al vault {VAULT_LABELS[vault].toLowerCase()}</DialogTitle>
          <DialogDescription>{decision ?? 'Confirma el destino.'}</DialogDescription>
        </DialogHeader>
        <Input value={path} onChange={(event) => setPath(event.target.value)} aria-label="Ruta" />
        {moves && sync.link && (
          <p className="text-xs text-amber-600 dark:text-amber-500">
            El archivo se moverá desde {VAULT_LABELS[sync.link.vault]} · {sync.link.path}.
          </p>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={!path.trim()} onClick={() => onConfirm(path.trim(), moves)}>
            {moves ? 'Mover y exportar' : 'Exportar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LinkDialog({
  noteId,
  onClose,
  onPick,
}: {
  noteId: string;
  onClose: () => void;
  onPick: (vault: VaultId, path: string) => void;
}) {
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Vincular un archivo existente</DialogTitle>
          <DialogDescription>
            Solo se añadirá agentdesk_id a su frontmatter. Si los textos difieren, tendrás que elegir.
          </DialogDescription>
        </DialogHeader>
        <FilePicker noteId={noteId} action="Vincular" onPick={onPick} />
      </DialogContent>
    </Dialog>
  );
}

/** Search among the files the worker has seen and no note owns. */
export function FilePicker({
  noteId,
  action,
  onPick,
}: {
  noteId?: string;
  action: string;
  onPick: (vault: VaultId, path: string) => void;
}) {
  const [vault, setVault] = useState<VaultId>('main');
  const [search, setSearch] = useState('');
  const [files, setFiles] = useState<{ path: string }[]>([]);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ vault, q: search, ...(noteId ? { noteId } : {}) });
      api
        .get<{ files: { path: string }[] }>(`/api/obsidian/files?${params}`)
        .then((data) => !cancelled && setFiles(data.files))
        .catch(fail);
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [vault, search, noteId]);

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex gap-1">
        {(['main', 'discarded'] as const).map((id) => (
          <Button
            key={id}
            size="sm"
            variant={vault === id ? 'secondary' : 'ghost'}
            aria-pressed={vault === id}
            onClick={() => setVault(id)}
          >
            {VAULT_LABELS[id]}
          </Button>
        ))}
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Buscar por ruta"
          aria-label="Buscar archivo"
          className="h-8"
        />
      </div>
      <ul className="max-h-64 divide-y divide-border overflow-y-auto text-xs">
        {files.map((file) => (
          <li key={file.path} className="flex items-center justify-between gap-2 py-1">
            <span className="min-w-0 break-all">{file.path}</span>
            <Button size="sm" variant="ghost" onClick={() => onPick(vault, file.path)}>
              {action}
            </Button>
          </li>
        ))}
        {files.length === 0 && <li className="py-2 text-muted-foreground">Sin resultados.</li>}
      </ul>
    </div>
  );
}
