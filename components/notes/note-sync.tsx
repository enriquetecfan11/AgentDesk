'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { EmptyState, Loading } from '@/components/shared/states';
import { ConfirmButton } from '@/components/notes/confirm-button';
import type { NoteSyncController } from '@/components/notes/use-note-sync';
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
import { VAULT_LABELS, type NoteSyncDTO, type VaultId } from '@/lib/obsidian/types';
import type { NoteDTO } from '@/lib/types';

const fail = (error: unknown) =>
  toast.error(error instanceof Error ? error.message : 'No se pudo completar');

/** Linking and keeping in step. State and export are in the bar over the note. */
export function NoteSync({ controller }: { controller: NoteSyncController }) {
  const { sync, setDialog, send, unlink } = controller;

  if (!sync) return <Loading />;
  if (!sync.enabled) {
    return (
      <p className="text-xs text-muted-foreground">Integración desactivada (se activa en Ajustes).</p>
    );
  }

  const { link } = sync;

  return (
    <div className="space-y-2 text-xs">
      {link?.syncedHash && (
        <details>
          <summary className="cursor-pointer text-muted-foreground">Detalles técnicos</summary>
          <p className="mt-1 break-all font-mono text-2xs text-muted-foreground">
            SHA-256 {link.syncedHash}
          </p>
        </details>
      )}
      <div className="flex flex-wrap gap-1">
        {link ? (
          <>
            <Button size="sm" variant="outline" className="h-control-sm text-xs" onClick={() => void send({ action: 'sync' })}>
              Sincronizar
            </Button>
            {link.externalHash && (
              <Button size="sm" className="h-control-sm text-xs" onClick={() => setDialog('compare')}>
                Resolver conflicto
              </Button>
            )}
            <ConfirmButton
              title="¿Desvincular la nota?"
              description="El archivo se queda donde está, sin cambios. La nota deja de sincronizarse."
              action="Desvincular"
              onConfirm={() => void unlink()}
            >
              <Button size="sm" variant="ghost" className="h-control-sm text-xs">
                Desvincular
              </Button>
            </ConfirmButton>
          </>
        ) : (
          <Button size="sm" variant="outline" className="h-control-sm text-xs" onClick={() => setDialog('link')}>
            Vincular archivo
          </Button>
        )}
      </div>
    </div>
  );
}

/** Export, link and conflict dialogs. Rendered once for the open note. */
export function NoteSyncDialogs({
  note,
  controller,
}: {
  note: NoteDTO;
  controller: NoteSyncController;
}) {
  const { sync, dialog, setDialog, send } = controller;
  if (!sync) return null;
  const { link } = sync;

  return (
    <>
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
    </>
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
          <p className="text-xs text-amber-700 dark:text-amber-400">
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
          className="h-control"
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
        {files.length === 0 && <li><EmptyState variant="inline" className="py-2" title="Sin resultados." /></li>}
      </ul>
    </div>
  );
}
