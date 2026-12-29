'use client';

import { Bot, ChevronDown, FileOutput, MoreHorizontal, TriangleAlert } from 'lucide-react';
import { useState } from 'react';

import { StatusDot } from '@/components/notes/status-dot';
import type { NoteSyncController } from '@/components/notes/use-note-sync';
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Textarea } from '@/components/ui/textarea';
import { formatTimestamp } from '@/lib/dates';
import {
  actionsFor,
  NOTE_ACTION_LABELS,
  NOTE_STATUS_LABELS,
  type NoteAction,
} from '@/lib/notes/lifecycle';
import { SYNC_STATUS_LABELS, VAULT_LABELS, type VaultId } from '@/lib/obsidian/types';
import type { NoteDetailDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

const BUTTON = 'h-7 gap-1 px-2 text-[11px]';

/**
 * The decision about the open note and where it goes: state, the actions that
 * apply to it, and the vault, path, export and synchronisation.
 */
export function ReviewBar({
  detail,
  dirty,
  controller,
  onTransition,
}: {
  detail: NoteDetailDTO;
  /** A decision is about the saved text, never about a draft. */
  dirty: boolean;
  controller: NoteSyncController;
  onTransition: (action: NoteAction, comment: string) => Promise<boolean>;
}) {
  const { note } = detail;
  const { sync, setDialog } = controller;
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [comment, setComment] = useState('');
  const [confirming, setConfirming] = useState<'archive' | 'discard' | null>(null);

  async function run(action: NoteAction, text = '') {
    setBusy(true);
    const ok = await onTransition(action, text);
    setBusy(false);
    return ok;
  }

  const actions = actionsFor(note.status);
  const can = (action: NoteAction) => actions.includes(action);
  const off = busy || dirty;
  const archived = note.status === 'archived';
  const discarded = note.status === 'discarded';
  const enabled = Boolean(sync?.enabled);
  const exportMain = enabled && !archived && !discarded;
  const exportDiscarded = enabled && !archived && note.status !== 'approved';

  const pendingReview = note.status === 'pending_review' || note.status === 'in_review';
  const requested =
    note.status === 'changes_requested'
      ? [...detail.reviews].reverse().find((review) => review.kind === 'changes_requested')
      : undefined;

  return (
    <section aria-label="Revisión y destino" className="border-b border-border px-3 py-1.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="flex min-w-0 items-center gap-1.5 text-xs">
          <StatusDot status={note.status} />
          <span className="font-medium">{NOTE_STATUS_LABELS[note.status]}</span>
          <span className="text-muted-foreground">v{note.version}</span>
          {note.authorType === 'agent' && (
            <span className="inline-flex min-w-0 items-center gap-1 text-muted-foreground">
              <Bot className="size-3 shrink-0" aria-hidden />
              <span className="truncate">{note.authorName}</span>
            </span>
          )}
        </p>

        <div className="ml-auto flex flex-wrap items-center gap-1">
          {can('submit') && (
            <Button size="sm" className={BUTTON} disabled={off} onClick={() => void run('submit')}>
              {NOTE_ACTION_LABELS.submit}
            </Button>
          )}
          {can('restore') && (
            <Button size="sm" className={BUTTON} disabled={off} onClick={() => void run('restore')}>
              {NOTE_ACTION_LABELS.restore}
            </Button>
          )}
          {can('start_review') && (
            <Button
              size="sm"
              variant="ghost"
              className={BUTTON}
              disabled={off}
              onClick={() => void run('start_review')}
            >
              {NOTE_ACTION_LABELS.start_review}
            </Button>
          )}
          {can('approve') && (
            <Button size="sm" className={BUTTON} disabled={off} onClick={() => void run('approve')}>
              {NOTE_ACTION_LABELS.approve}
            </Button>
          )}
          {can('request_changes') && (
            <Button
              size="sm"
              variant="outline"
              className={BUTTON}
              disabled={off}
              onClick={() => setAsking(true)}
            >
              {NOTE_ACTION_LABELS.request_changes}
            </Button>
          )}
          {can('discard') && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" className={BUTTON} disabled={off}>
                  {NOTE_ACTION_LABELS.discard}
                  <ChevronDown className="size-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setConfirming('discard')}>
                  Descartar
                </DropdownMenuItem>
                {exportDiscarded && (
                  <DropdownMenuItem onSelect={() => setDialog('discarded')}>
                    Descartar y exportar…
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {(exportMain || (discarded && exportDiscarded)) && (
            <Button
              size="sm"
              variant={note.status === 'approved' ? 'default' : 'outline'}
              className={BUTTON}
              disabled={off}
              onClick={() => setDialog(discarded ? 'discarded' : 'main')}
            >
              <FileOutput className="size-3" />
              {discarded
                ? 'Exportar a descartes'
                : note.status === 'approved'
                  ? 'Exportar'
                  : 'Aprobar y exportar'}
            </Button>
          )}
          {can('archive') && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 text-muted-foreground"
                  disabled={off}
                  aria-label="Más acciones de revisión"
                  title="Más acciones"
                >
                  <MoreHorizontal className="size-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setConfirming('archive')}>
                  {NOTE_ACTION_LABELS.archive}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      {pendingReview && note.authorType === 'agent' && (
        <p className="text-[11px] text-muted-foreground">Esperando tu revisión.</p>
      )}
      {requested && (
        <p className="line-clamp-2 text-[11px] text-muted-foreground" title={requested.body}>
          Cambios pedidos por {requested.userName}: {requested.body}
        </p>
      )}
      {(archived || discarded) && (
        <p className="text-[11px] text-muted-foreground">Restáurala para editarla.</p>
      )}
      {dirty && (
        <p className="text-[11px] text-muted-foreground">
          Las decisiones se toman sobre el texto guardado.
        </p>
      )}

      <Destination detail={detail} controller={controller} />

      <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirming === 'archive' ? '¿Archivar la nota?' : '¿Descartar la nota?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Dejará de poder editarse hasta que la restaures.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirming && void run(confirming)}>
              {confirming && NOTE_ACTION_LABELS[confirming]}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Pedir cambios</DialogTitle>
            <DialogDescription>El agente leerá este comentario.</DialogDescription>
          </DialogHeader>
          <Textarea
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            rows={4}
            maxLength={4000}
            aria-label="Qué cambios pides"
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAsking(false)}>
              Cancelar
            </Button>
            <Button
              disabled={busy || !comment.trim()}
              onClick={async () => {
                if (await run('request_changes', comment.trim())) {
                  setComment('');
                  setAsking(false);
                }
              }}
            >
              Pedir cambios
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

/** Vault, path, export state and synchronisation, as the server reports them. */
function Destination({
  detail,
  controller,
}: {
  detail: NoteDetailDTO;
  controller: NoteSyncController;
}) {
  const { note } = detail;
  const { sync, pending, setDialog } = controller;

  if (!sync) return <p className="mt-1 text-[11px] text-muted-foreground">Comprobando destino…</p>;
  if (!sync.enabled && !sync.link) {
    return (
      <p className="mt-1 text-[11px] text-muted-foreground">
        Integración con Obsidian desactivada (se activa en Ajustes).
      </p>
    );
  }

  const { link } = sync;
  const vault: VaultId = link?.vault ?? (note.status === 'discarded' ? 'discarded' : 'main');
  const path = link?.path ?? sync.suggestions[vault];
  const last = sync.jobs[0];
  const failed = !pending && last?.status === 'failed';
  const broken =
    sync.status === 'conflict' ||
    sync.status === 'error' ||
    sync.status === 'missing' ||
    sync.status === 'duplicate';

  return (
    <>
      <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[11px]">
        <Fact term="Vault">{VAULT_LABELS[vault]}</Fact>
        <Fact term={link ? 'Ruta' : 'Ruta sugerida'}>
          <span className="break-all font-mono">{path}</span>
        </Fact>
        <Fact term="Exportación">
          {pending ? (
            'En cola…'
          ) : failed ? (
            <span className="text-destructive">Falló la última operación</span>
          ) : link?.syncedAt ? (
            `v${link.syncedVersion} · ${formatTimestamp(link.syncedAt)}`
          ) : (
            'Sin exportar'
          )}
        </Fact>
        <Fact term="Sincronización">
          <span
            role="status"
            className={cn(
              'inline-flex items-center gap-1',
              broken && 'text-destructive',
              sync.status === 'pending' && 'text-warning',
            )}
          >
            {broken && <TriangleAlert className="size-3" aria-hidden />}
            {SYNC_STATUS_LABELS[sync.status]}
          </span>
        </Fact>
      </dl>
      {link?.message && <p className="text-[11px] text-warning">{link.message}</p>}
      {failed && last.error && <p className="text-[11px] text-destructive">{last.error}</p>}
      {pending && !sync.workerOnline && (
        <p className="text-[11px] text-warning">El worker no responde.</p>
      )}
      {link?.externalHash && sync.enabled && (
        <Button size="sm" className={cn(BUTTON, 'mt-1')} onClick={() => setDialog('compare')}>
          Resolver conflicto
        </Button>
      )}
    </>
  );
}

function Fact({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 gap-1">
      <dt className="shrink-0 text-muted-foreground">{term}:</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}
