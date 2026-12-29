import { AgentPanel, PanelEmpty } from '@/components/agents/agent-panel';
import { formatTimestamp } from '@/lib/dates';
import type { McpRequestDTO, McpRequestStatus } from '@/lib/types';
import { cn } from '@/lib/utils';

const STATUS_META: Record<McpRequestStatus, { label: string; dot: string }> = {
  ok: { label: 'Correcta', dot: 'bg-emerald-500' },
  denied: { label: 'Denegada', dot: 'bg-amber-500' },
  error: { label: 'Error', dot: 'bg-red-500' },
};

/** The latest MCP tool calls of this agent; each row opens to its arguments. */
export function AgentRequests({ requests }: { requests: McpRequestDTO[] }) {
  return (
    <AgentPanel title="Peticiones MCP" description="Las últimas 50">
      {requests.length === 0 ? (
        <PanelEmpty>Todavía no ha hecho ninguna petición.</PanelEmpty>
      ) : (
        <ul className="max-h-96 divide-y divide-border overflow-y-auto">
          {requests.map((request) => {
            const meta = STATUS_META[request.status];

            return (
              <li key={request.id}>
                <details>
                  <summary className="flex cursor-pointer flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-2 text-xs hover:bg-muted/50">
                    <span className={cn('size-1.5 shrink-0 rounded-full', meta.dot)} aria-hidden />
                    <code className="min-w-0 flex-1 truncate font-mono">{request.tool}</code>
                    <span className="text-2xs text-muted-foreground">{meta.label}</span>
                    <span className="text-2xs text-muted-foreground">{request.durationMs} ms</span>
                    <span className="text-2xs text-muted-foreground">
                      {formatTimestamp(request.createdAt)}
                    </span>
                  </summary>
                  <div className="space-y-1 px-3 pb-2 text-2xs text-muted-foreground">
                    <p>Token: {request.tokenName ?? 'eliminado'}</p>
                    {request.error && <p className="break-words">{request.error}</p>}
                    <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-sm bg-muted p-2 font-mono">
                      {JSON.stringify(request.args, null, 2)}
                    </pre>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </AgentPanel>
  );
}
