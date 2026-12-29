'use client';

import { ArrowLeft, Check, ChevronRight, Loader2, Pencil, Undo2, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/shared/states';
import { formatCountdown } from '@/components/approvals/countdown';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { api, type ApiError } from '@/lib/api-client';
import { APPROVAL_STATUS_META, RISK_META, TASK_STATUS_META } from '@/lib/constants';
import { formatTimestamp } from '@/lib/dates';
import type { ApprovalDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

/**
 * One approval and its decision.
 *
 * Every argument the agent sent is on screen, complete and unedited: a summary
 * of what you are approving is not what you are approving. The raw JSON folds
 * away, and editing is a separate, opt-in textarea, so the original stays
 * visible next to the change.
 *
 * The parent keys this by approval id, so a reason typed for one decision can
 * never ride along to the next.
 */
export function ApprovalDetail({
  approval,
  onBack,
  onDecided,
}: {
  approval: ApprovalDTO;
  onBack: () => void;
  onDecided: () => void;
}) {
  const [reason, setReason] = useState('');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);

  const original = useMemo(() => JSON.stringify(approval.payload, null, 2), [approval.payload]);

  // New arguments from the server mean a clean slate.
  useEffect(() => {
    setEditing(false);
    setDraft(original);
  }, [original]);

  const risk = RISK_META[approval.risk];
  const statusMeta = APPROVAL_STATUS_META[approval.status];
  const pending = approval.status === 'pending';

  async function decide(action: 'approve' | 'reject') {
    if (action === 'reject' && reason.trim().length === 0) {
      toast.error('Un rechazo necesita un motivo: el agente lo recibe y actúa con él');
      reasonRef.current?.focus();
      return;
    }

    let payload: Record<string, unknown> | undefined;
    if (action === 'approve' && editing) {
      try {
        const parsed: unknown = JSON.parse(draft);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
          toast.error('Los argumentos tienen que ser un objeto JSON');
          return;
        }
        payload = parsed as Record<string, unknown>;
      } catch {
        toast.error('Ese JSON no se puede leer: revísalo antes de aprobar');
        return;
      }
    }

    setBusy(action);
    try {
      await api.patch(`/api/approvals/${approval.id}`, {
        action,
        ...(payload === undefined ? {} : { payload }),
        ...(reason.trim().length > 0 ? { reason: reason.trim() } : {}),
      });

      toast.success(
        action === 'approve'
          ? payload
            ? 'Aprobada con tus cambios'
            : 'Aprobada'
          : 'Rechazada: el agente recibirá el motivo',
      );
      onDecided();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo decidir');
      // Someone else, or the clock, answered first: show what actually holds.
      if ((error as ApiError).status === 409) onDecided();
    } finally {
      setBusy(null);
    }
  }

  return (
    <article className="flex min-h-0 flex-1 flex-col" aria-label={approval.title}>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl space-y-4 px-4 py-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 py-1 text-xs text-muted-foreground hover:text-foreground lg:hidden"
          >
            <ArrowLeft className="size-3.5" />
            Aprobaciones
          </button>

          <header className="space-y-1.5">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs">
              <span className={cn('inline-flex items-center gap-1.5', statusMeta.text)}>
                <span className={cn('size-1.5 rounded-full', statusMeta.dot)} aria-hidden />
                {statusMeta.label}
              </span>
              <span className={cn('inline-flex items-center gap-1.5', risk.text)}>
                <span className={cn('size-1.5 rounded-full', risk.dot)} aria-hidden />
                Riesgo {risk.label.toLowerCase()}
              </span>
              <code className="break-all font-mono text-muted-foreground">{approval.tool}</code>
            </p>
            <h2 className="break-words text-base font-semibold tracking-tight">{approval.title}</h2>
            {approval.summary && (
              <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
                {approval.summary}
              </p>
            )}
          </header>

          <dl className="grid gap-x-4 gap-y-2 rounded-lg border border-border bg-card px-3 py-2.5 text-xs sm:grid-cols-2">
            <Fact label="Pedida por">
              {approval.agent ? (
                <Link href={`/agents/${approval.agent.id}`} className="underline-offset-2 hover:underline">
                  {approval.agent.name}
                </Link>
              ) : (
                'Un agente'
              )}
            </Fact>
            <Fact label="Tarea">
              {approval.task ? (
                <>
                  <Link
                    href={`/tasks?tarea=${approval.task.id}`}
                    className="underline-offset-2 hover:underline"
                  >
                    {approval.task.title}
                  </Link>
                  <span className="text-muted-foreground">
                    {' '}
                    · {TASK_STATUS_META[approval.task.status].label}
                  </span>
                </>
              ) : (
                '—'
              )}
            </Fact>
            <Fact label="Pedida el">{formatTimestamp(approval.createdAt)}</Fact>
            <Fact label={pending ? 'Caduca el' : 'Plazo'}>
              {formatTimestamp(approval.expiresAt)}
            </Fact>
            {approval.runId && (
              <Fact label="Ejecución">
                <Link href={`/runs/${approval.runId}`} className="font-mono underline-offset-2 hover:underline">
                  {approval.runId.slice(0, 8)}
                </Link>
              </Fact>
            )}
            {approval.consumedAt && (
              <Fact label="Permiso usado">{formatTimestamp(approval.consumedAt)}</Fact>
            )}
          </dl>

          {!pending && (
            <section className="space-y-1 rounded-lg border border-border px-3 py-2.5 text-xs">
              <p>
                <span className={statusMeta.text}>{statusMeta.label}</span>
                {approval.decidedByUserName ? ` por ${approval.decidedByUserName}` : ''}
                {approval.decidedAt ? ` · ${formatTimestamp(approval.decidedAt)}` : ''}
              </p>
              {approval.reason && (
                <p className="whitespace-pre-wrap break-words text-muted-foreground">
                  {approval.reason}
                </p>
              )}
              {approval.status === 'expired' && (
                <p className="text-muted-foreground">Cuenta como rechazada.</p>
              )}
            </section>
          )}

          <section className="space-y-1.5">
            <h3 className="text-2xs font-medium uppercase tracking-wide text-muted-foreground">
              Lo que te está pidiendo, tal cual
            </h3>
            <Arguments payload={approval.payload} />
            <p className="text-2xs text-muted-foreground">
              AgentDesk es la puerta, no el ejecutor: lo aprobado lo ejecuta el agente. La única
              excepción es una delegación propuesta, que se crea al aprobarla.
            </p>
            <Fold title="Parámetros técnicos (JSON)">
              <Json value={original} />
            </Fold>
          </section>

          {approval.payloadEdited && (
            <section className="space-y-1.5">
              <h3 className="text-2xs font-medium uppercase tracking-wide text-muted-foreground">
                Argumentos con los que se aprobó
              </h3>
              <Arguments payload={approval.payloadEdited} />
              <Fold title="JSON aprobado">
                <Json value={JSON.stringify(approval.payloadEdited, null, 2)} />
              </Fold>
            </section>
          )}

          {pending && editing && (
            <section className="space-y-1.5">
              <Label htmlFor="approval-payload" className="text-xs">
                Argumentos con los que quieres aprobarlo
              </Label>
              <Textarea
                id="approval-payload"
                autoFocus
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                spellCheck={false}
                className="min-h-48 font-mono text-2xs"
              />
              <p className="text-2xs text-muted-foreground">
                Lo que escribas aquí es lo que recibirá el agente. Lo que pidió se conserva arriba.
              </p>
            </section>
          )}
        </div>
      </div>

      {pending && (
        <footer className="shrink-0 border-t border-border bg-background">
          <div className="mx-auto max-w-3xl space-y-2 px-4 py-3">
            <Label htmlFor="approval-reason" className="sr-only">
              Motivo o respuesta
            </Label>
            <Textarea
              id="approval-reason"
              ref={reasonRef}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Motivo o respuesta (obligatorio si rechazas)"
              className="min-h-14 text-xs"
            />
            <div className="flex flex-wrap items-center gap-2">
              <p className="mr-auto text-2xs text-muted-foreground">
                {formatCountdown(approval.secondsLeft)}. Si caduca cuenta como rechazada.
              </p>
              <Button
                size="sm"
                variant="outline"
                disabled={busy !== null}
                className="gap-1.5 text-destructive hover:text-destructive"
                onClick={() => void decide('reject')}
              >
                {busy === 'reject' ? <Loader2 className="size-3.5 animate-spin" /> : <X className="size-3.5" />}
                Rechazar
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy !== null}
                className="gap-1.5"
                onClick={() => {
                  setDraft(original);
                  setEditing(!editing);
                }}
              >
                {editing ? <Undo2 className="size-3.5" /> : <Pencil className="size-3.5" />}
                {editing ? 'Descartar edición' : 'Editar'}
              </Button>
              <Button
                size="sm"
                disabled={busy !== null}
                className="gap-1.5"
                onClick={() => void decide('approve')}
              >
                {busy === 'approve' ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Check className="size-3.5" />
                )}
                {editing ? 'Aprobar con cambios' : 'Aprobar'}
              </Button>
            </div>
          </div>
        </footer>
      )}
    </article>
  );
}

/** Each argument with its name. Nothing is shortened or reworded. */
function Arguments({ payload }: { payload: Record<string, unknown> }) {
  const entries = Object.entries(payload);
  if (entries.length === 0) {
    return <EmptyState variant="inline" title="Sin argumentos." />;
  }

  return (
    <dl className="divide-y divide-border overflow-hidden rounded-lg border border-border">
      {entries.map(([key, value]) => (
        <div key={key} className="grid gap-1 px-3 py-2 text-xs sm:grid-cols-[10rem_minmax(0,1fr)]">
          <dt className="break-all font-mono text-2xs text-muted-foreground">{key}</dt>
          <dd className="max-h-64 overflow-auto whitespace-pre-wrap break-words">
            {typeof value === 'string' && value !== '' ? (
              value
            ) : (
              <code className="font-mono text-2xs">{JSON.stringify(value, null, 2)}</code>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Fold({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-center gap-1 rounded-md py-1 text-2xs text-muted-foreground hover:text-foreground">
        <ChevronRight className="size-3 transition-transform group-open:rotate-90" aria-hidden />
        {title}
      </summary>
      {children}
    </details>
  );
}

function Json({ value }: { value: string }) {
  return (
    <pre className="max-h-64 overflow-auto rounded-md border border-border bg-muted/30 px-3 py-2 font-mono text-2xs leading-relaxed">
      {value}
    </pre>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-2xs text-muted-foreground">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}
