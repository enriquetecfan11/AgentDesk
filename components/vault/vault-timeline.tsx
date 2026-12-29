'use client';

import { Bot, FilePen, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Loading } from '@/components/shared/states';
import { Timeline, type TimelineItem } from '@/components/notes/timeline';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import type { VaultFileDTO, VaultProposalDTO, VaultVersionDTO } from '@/lib/vault/types';

const PROPOSAL: Record<VaultProposalDTO['status'], string> = {
  pending: 'pendiente',
  approved: 'aprobada, escribiendo',
  applied: 'aplicada',
  rejected: 'rechazada',
  failed: 'no se pudo aplicar',
};

/** Saved versions of one vault file and what agents proposed for it. */
export function VaultTimeline({
  file,
  onRestore,
}: {
  file: VaultFileDTO;
  onRestore: (version: VaultVersionDTO) => void;
}) {
  const [versions, setVersions] = useState<VaultVersionDTO[] | null>(null);
  const [proposals, setProposals] = useState<VaultProposalDTO[]>([]);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .get<{ versions: VaultVersionDTO[] }>(`/api/vault/files/${file.id}/versions`)
      .then((data) => !cancelled && setVersions(data.versions))
      .catch(() => !cancelled && setFailed('No se pudo cargar el historial.'));
    api
      .get<{ proposals: VaultProposalDTO[] }>('/api/vault/proposals')
      .then(
        (data) =>
          !cancelled &&
          setProposals(
            data.proposals.filter(
              (proposal) =>
                proposal.fileId === file.id ||
                (proposal.vault === file.vault && proposal.path === file.path),
            ),
          ),
      )
      .catch(() => !cancelled && setFailed('No se pudieron cargar las propuestas.'));
    return () => {
      cancelled = true;
    };
  }, [file.id, file.vault, file.path]);

  const items: TimelineItem[] = [
    ...(versions ?? []).map((version) => ({
      id: `version-${version.number}`,
      at: version.createdAt,
      icon: FilePen,
      title: `v${version.number}${version.hash === file.hash ? ' · actual' : ''}`,
      who: version.author === 'external' ? 'Cambio externo' : version.author,
      body: (
        <details>
          <summary className="cursor-pointer text-[11px] text-muted-foreground">
            Ver el texto
          </summary>
          <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted/40 p-2 text-[11px]">
            {version.content}
          </pre>
          {version.hash !== file.hash && (
            <Button
              size="sm"
              variant="ghost"
              className="h-6 gap-1 px-1 text-[11px]"
              onClick={() => onRestore(version)}
            >
              <RotateCcw className="size-3" />
              Restaurar
            </Button>
          )}
        </details>
      ),
    })),
    ...proposals.map((proposal) => ({
      id: `proposal-${proposal.id}`,
      at: proposal.createdAt,
      icon: Bot,
      tone:
        proposal.status === 'failed'
          ? ('danger' as const)
          : proposal.status === 'pending'
            ? ('warning' as const)
            : undefined,
      title: `Propuesta · ${PROPOSAL[proposal.status]}`,
      who: proposal.agentName,
      body: proposal.reason ? <p className="break-words">{proposal.reason}</p> : undefined,
    })),
  ];

  return (
    <>
      {failed && (
        <p role="alert" className="text-destructive">
          {failed}
        </p>
      )}
      {versions === null && !failed ? (
        <Loading />
      ) : (
        <Timeline items={items} />
      )}
      <p className="border-t border-border pt-2 text-[11px] text-muted-foreground">
        Versiones guardadas y propuestas (con la fecha en que se hicieron, no la de la decisión).
        Los archivos de un vault no tienen comentarios ni historial de sincronización propio.
      </p>
    </>
  );
}
