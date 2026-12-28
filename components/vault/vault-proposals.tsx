'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';

import { waitForJob } from '@/components/vault/operations';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import { formatTimestamp } from '@/lib/dates';
import { VAULT_LABELS } from '@/lib/obsidian/types';
import type { VaultProposalDTO } from '@/lib/vault/types';

const STATUS: Record<VaultProposalDTO['status'], string> = {
  pending: 'Pendiente',
  approved: 'Aprobada, escribiendo',
  applied: 'Aplicada',
  rejected: 'Rechazada',
  failed: 'No se pudo aplicar',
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

  const text = 'mt-1 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-muted/40 p-2 text-[11px]';

  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
      <h1 className="text-sm font-semibold">Propuestas de agentes</h1>
      {proposals === null && <p className="text-xs text-muted-foreground">Cargando…</p>}
      {proposals?.length === 0 && (
        <p className="text-xs text-muted-foreground">Ningún agente ha propuesto cambios en los vaults.</p>
      )}
      {proposals?.map((proposal) => (
        <article key={proposal.id} className="space-y-2 rounded-lg border border-border p-3 text-xs">
          <header className="flex flex-wrap items-center gap-2">
            <span className="font-medium">
              {proposal.agentName} quiere {proposal.action === 'create' ? 'crear' : 'modificar'}
            </span>
            <code className="min-w-0 break-all">
              {VAULT_LABELS[proposal.vault]} / {proposal.path}
            </code>
            <span className="ml-auto text-muted-foreground">
              {STATUS[proposal.status]} · {formatTimestamp(proposal.createdAt)}
            </span>
          </header>
          {proposal.reason && <p>{proposal.reason}</p>}
          {proposal.message && <p className="text-destructive">{proposal.message}</p>}
          {proposal.status === 'pending' && (
            <>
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
              <div className="flex gap-2">
                <Button size="sm" className="h-7 text-xs" disabled={busy !== null} onClick={() => void decide(proposal.id, 'approve')}>
                  Aprobar y escribir
                </Button>
                <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy !== null} onClick={() => void decide(proposal.id, 'reject')}>
                  Rechazar
                </Button>
              </div>
            </>
          )}
        </article>
      ))}
    </div>
  );
}
