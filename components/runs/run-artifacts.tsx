import { Download, ExternalLink, FileText } from 'lucide-react';

import { AgentPanel, PanelEmpty } from '@/components/agents/agent-panel';
import { formatBytes } from '@/components/runs/format';
import { formatTimestamp } from '@/lib/dates';
import type { ArtifactDTO } from '@/lib/types';

export function RunArtifacts({ artifacts }: { artifacts: ArtifactDTO[] }) {
  return (
    <AgentPanel title="Artefactos" description={`${artifacts.length}`}>
      {artifacts.length === 0 ? (
        <PanelEmpty>Este run no dejó artefactos.</PanelEmpty>
      ) : (
        <ul className="divide-y divide-border">
          {artifacts.map((artifact) => (
            <li key={artifact.id} className="space-y-1 px-3 py-2">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <FileText className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate text-xs">{artifact.name}</span>
                <span className="text-[11px] text-muted-foreground">
                  {artifact.kind}
                  {artifact.sizeBytes !== null && ` · ${formatBytes(artifact.sizeBytes)}`}
                  {` · ${formatTimestamp(artifact.createdAt)}`}
                </span>
                {artifact.downloadUrl ? (
                  <a
                    href={artifact.downloadUrl}
                    download
                    className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                  >
                    <Download className="size-3.5" />
                    Descargar
                  </a>
                ) : (
                  <a
                    href={`/api/artifacts/${artifact.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                  >
                    <ExternalLink className="size-3.5" />
                    Ver
                  </a>
                )}
              </div>
              {artifact.content && (
                <details>
                  <summary className="cursor-pointer text-[11px] text-muted-foreground hover:text-foreground">
                    Vista previa
                  </summary>
                  <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-muted/30 px-3 py-2 font-mono text-[11px]">
                    {artifact.content}
                  </pre>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </AgentPanel>
  );
}
