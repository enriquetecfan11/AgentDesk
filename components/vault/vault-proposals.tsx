'use client';

import { Bot } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';

import { EmptyState, Loading } from '@/components/shared/states';
import { Fact, Facts, REVIEW_BUTTON } from '@/components/notes/review-parts';
import { waitForJob } from '@/components/vault/operations';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import { formatTimestamp } from '@/lib/dates';
import { VAULT_LABELS } from '@/lib/obsidian/types';
import { cn } from '@/lib/utils';
import type { VaultProposalDTO } from '@/lib/vault/types';

const STATUS: Record<VaultProposalDTO['status'], string> = {
  pending: 'Pendiente',
  approved: 'Aprobada, escribiendo',
  applied: 'Aplicada',
  rejected: 'Rechazada',
  failed: 'No se pudo aplicar',
};

/** The same colours the states of a note use. */
const DOT: Record<VaultProposalDTO['status'], string> = {
  pending: 'bg-warning',
  approved: 'bg-accent',
  applied: 'bg-success',
  rejected: 'bg-muted-foreground/30',
  failed: 'bg-destructive',
};

/** What agents want to write. A person approves each one. */
export function VaultProposals({ onChanged }: { onChanged: () => void }) {
  const [proposals, setProposals] = useState<VaultProposalDTO[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api.get<{ proposals: VaultProposalDTO[] }>('/api/vault/proposals');
      setProposals(data.proposals);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudieron cargar las propuestas');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function decide(id: string, decision: 'approve' | 'reject') {
    setBusy(id);
    try {
      const { jobId } = await api.patch<{ jobId: string | null }>(`/api/vault/proposals/${id}`, { decision });
      if (jobId) await waitForJob(jobId);
      toast.success(decision === 'approve' ? 'Cambio escrito en el vault' : 'Propuesta rechazada');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo decidir');
    } finally {
      await load();
      onChanged();
      setBusy(null);
    }
  }

  const text = 'mt-1 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-muted/40 p-2 text-2xs';

  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
      <h1 className="text-sm font-semibold">Propuestas de agentes</h1>
      {proposals === null && <Loading />}
      {proposals?.length === 0 && (
        <EmptyState variant="inline" title="Ningún agente ha propuesto cambios en los vaults." />
      )}
      {proposals?.map((proposal) => (
        <article key={proposal.id} className="overflow-hidden rounded-lg border border-border text-xs">
          <section aria-label="Revisión y destino" className="border-b border-border px-3 py-1.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className="flex min-w-0 items-center gap-1.5">
                <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', DOT[proposal.status])} />
                <span className="font-medium">{STATUS[proposal.status]}</span>
                <span className="inline-flex min-w-0 items-center gap-1 text-muted-foreground">
                  <Bot className="size-3 shrink-0" aria-hidden />
                  <span className="truncate">{proposal.agentName}</span>
                </span>
              </p>
              {proposal.status === 'pending' && (
                <div className="ml-auto flex flex-wrap gap-1">
                  <Button size="sm" className={REVIEW_BUTTON} disabled={busy !== null} onClick={() => void decide(proposal.id, 'approve')}>
                    Aprobar y escribir
                  </Button>
                  <Button size="sm" variant="outline" className={REVIEW_BUTTON} disabled={busy !== null} onClick={() => void decide(proposal.id, 'reject')}>
                    Rechazar
                  </Button>
                </div>
              )}
            </div>
            <Facts>
              <Fact term="Destino">Vault {VAULT_LABELS[proposal.vault].toLowerCase()}</Fact>
              <Fact term="Ruta">
                <span className="break-all font-mono">{proposal.path}</span>
              </Fact>
              <Fact term="Cambio">{proposal.action === 'create' ? 'Crear archivo' : 'Modificar archivo'}</Fact>
              <Fact term="Propuesta">{formatTimestamp(proposal.createdAt)}</Fact>
            </Facts>
          </section>
          <div className="space-y-2 p-3 empty:hidden">
            {proposal.reason && <p>{proposal.reason}</p>}
            {proposal.message && <p className="text-destructive">{proposal.message}</p>}
            {proposal.status === 'pending' && (
                <div className="grid gap-2 md:grid-cols-2">
                  {proposal.action === 'update' && (
                    <div>
                      <p className="text-muted-foreground">Ahora</p>
                      <pre className={text}>{proposal.current ?? 'El archivo ya no está'}</pre>
                    </div>
                  )}
                  <div>
                    <p className="text-muted-foreground">Propuesto</p>
                    <pre className={text}>{proposal.content}</pre>
                  </div>
                </div>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}
