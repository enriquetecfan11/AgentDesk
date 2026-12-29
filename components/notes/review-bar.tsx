'use client';

import { Bot, MoreHorizontal, TriangleAlert } from 'lucide-react';
import { useState } from 'react';

import { Fact, Facts, REVIEW_BUTTON } from '@/components/notes/review-parts';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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

type Destination = 'agentdesk' | VaultId;

const DESTINATIONS: { id: Destination; label: string }[] = [
  { id: 'agentdesk', label: 'AgentDesk' },
  { id: 'main', label: `Vault ${VAULT_LABELS.main.toLowerCase()}` },
  { id: 'discarded', label: `Vault ${VAULT_LABELS.discarded.toLowerCase()}` },
];

type Primary = {
  label: string;
  /** The lifecycle action it runs, when it is one. */
  action?: NoteAction;
  run: () => void;
};

/**
 * The decision about the open note: where it should go, the one action that
 * takes it there from its current state, and where it really is.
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
  const [chosen, setChosen] = useState<Destination | null>(null);

  async function run(action: NoteAction, text = '') {
    setBusy(true);
    const ok = await onTransition(action, text);
    setBusy(false);
    return ok;
  }

  // Until the person picks one, the vault that already holds the note.
  const destination: Destination = chosen ?? sync?.link?.vault ?? 'agentdesk';
  const actions = actionsFor(note.status);
  const can = (action: NoteAction) => actions.includes(action);
  const off = busy || dirty;
  const archived = note.status === 'archived';
  const discarded = note.status === 'discarded';
  const approved = note.status === 'approved';

  const act = (action: NoteAction) => {
    if (action === 'request_changes') setAsking(true);
    else if (action === 'archive' || action === 'discard') setConfirming(action);
    else void run(action);
  };
  const lifecycle = (action: NoteAction): Primary => ({
    label: NOTE_ACTION_LABELS[action],
    action,
    run: () => act(action),
  });

  /** The same operations as always, picked by destination and state. */
  function primaryAction(): { primary?: Primary; why?: string } {
    if (archived) return { primary: lifecycle('restore') };

    if (destination === 'agentdesk') {
      if (can('restore')) return { primary: lifecycle('restore') };
      if (can('approve')) return { primary: lifecycle('approve') };
      if (can('submit')) return { primary: lifecycle('submit') };
      return { why: 'Ya está aprobada en AgentDesk.' };
    }

    if (!sync) return { why: 'Comprobando el destino…' };
    if (!sync.enabled) return { why: 'La integración con Obsidian está desactivada (Ajustes).' };

    const exportTo = (vault: VaultId, label: string) => ({
      primary: { label, run: () => setDialog(vault) },
    });

    if (destination === 'main') {
      if (discarded) {
        return { primary: lifecycle('restore'), why: 'Restáurala para llevarla al vault principal.' };
      }
      return exportTo('main', approved ? 'Exportar' : 'Aprobar y exportar');
    }

    if (approved) return { why: 'Una nota aprobada no se puede enviar a descartes.' };
    return exportTo('discarded', discarded ? 'Exportar a descartes' : 'Descartar y exportar');
  }

  const { primary, why } = primaryAction();

  // Asking for changes is always at hand; discarding only while it is the question.
  const beside: NoteAction[] = [
    ...(can('request_changes') ? (['request_changes'] as const) : []),
    ...(can('discard') && destination === 'agentdesk' ? (['discard'] as const) : []),
  ];
  const rest = actions.filter((action) => action !== primary?.action && !beside.includes(action));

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
          <span className="text-[11px] text-muted-foreground" aria-hidden>
            Destino
          </span>
          <Select value={destination} onValueChange={(next) => setChosen(next as Destination)}>
            <SelectTrigger className="h-7 w-40 text-[11px]" aria-label="Destino">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DESTINATIONS.map((item) => (
                <SelectItem key={item.id} value={item.id} className="text-xs">
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {primary && (
            <Button size="sm" className={REVIEW_BUTTON} disabled={off} onClick={primary.run}>
              {primary.label}
            </Button>
          )}
          {beside.map((action) => (
            <Button
              key={action}
              size="sm"
              variant="outline"
              className={REVIEW_BUTTON}
              disabled={off}
              onClick={() => act(action)}
            >
              {NOTE_ACTION_LABELS[action]}
            </Button>
          ))}
          {rest.length > 0 && (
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
                {rest.map((action) => (
                  <DropdownMenuItem key={action} onSelect={() => act(action)}>
                    {NOTE_ACTION_LABELS[action]}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      {why && <p className="text-[11px] text-muted-foreground">{why}</p>}
      {pendingReview && note.authorType === 'agent' && (
        <p className="text-[11px] text-muted-foreground">Esperando tu revisión.</p>
      )}
      {requested && (
        <p className="line-clamp-2 text-[11px] text-muted-foreground" title={requested.body}>
          Cambios pedidos por {requested.userName}: {requested.body}
        </p>
      )}
      {(archived || discarded) && !why && (
        <p className="text-[11px] text-muted-foreground">Restáurala para editarla.</p>
      )}
      {dirty && (
        <p className="text-[11px] text-muted-foreground">
          Las decisiones se toman sobre el texto guardado.
        </p>
      )}

      <Location controller={controller} destination={destination} />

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

/** Where the note really is, as the server reports it. */
function Location({
  controller,
  destination,
}: {
  controller: NoteSyncController;
  destination: Destination;
}) {
  const { sync, pending, setDialog } = controller;

  if (!sync) return <p className="mt-1 text-[11px] text-muted-foreground">Comprobando ubicación…</p>;

  const { link } = sync;
  const last = sync.jobs[0];
  const failed = !pending && last?.status === 'failed';
  const broken =
    sync.status === 'conflict' ||
    sync.status === 'error' ||
    sync.status === 'missing' ||
    sync.status === 'duplicate';
  // A path the note would take, only while it is not the one it has.
  const target =
    sync.enabled && destination !== 'agentdesk' && destination !== link?.vault
      ? sync.suggestions[destination]
      : null;

  return (
    <>
      <Facts>
        <Fact term="Ubicación actual">
          {link ? `Vault ${VAULT_LABELS[link.vault].toLowerCase()}` : 'Solo en AgentDesk'}
        </Fact>
        {link && (
          <Fact term="Ruta">
            <span className="break-all font-mono">{link.path}</span>
          </Fact>
        )}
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
            {pending ? 'En cola…' : SYNC_STATUS_LABELS[sync.status]}
          </span>
        </Fact>
        {link?.syncedAt && (
          <Fact term="Exportada">
            v{link.syncedVersion} · {formatTimestamp(link.syncedAt)}
          </Fact>
        )}
        {target && (
          <Fact term="Ruta sugerida en el destino">
            <span className="break-all font-mono">{target}</span>
          </Fact>
        )}
      </Facts>
      {link?.message && <p className="text-[11px] text-warning">{link.message}</p>}
      {failed && (
        <p className="text-[11px] text-destructive">
          Falló la última operación{last.error ? `: ${last.error}` : '.'}
        </p>
      )}
      {pending && !sync.workerOnline && (
        <p className="text-[11px] text-warning">El worker no responde.</p>
      )}
      {link?.externalHash && sync.enabled && (
        <Button size="sm" className={cn(REVIEW_BUTTON, 'mt-1')} onClick={() => setDialog('compare')}>
          Resolver conflicto
        </Button>
      )}
    </>
  );
}
