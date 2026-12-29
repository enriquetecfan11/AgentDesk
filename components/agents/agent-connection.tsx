'use client';

import { Check, Copy, KeyRound, Loader2, Send } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import { AgentPanel, PanelEmpty } from '@/components/agents/agent-panel';
import { blockedReason, isLiveToken } from '@/components/agents/agent-state';
import { NewTokenDialog } from '@/components/agents/token-dialog';
import { Button } from '@/components/ui/button';
import { scopeLabel } from '@/lib/agent-token';
import { api } from '@/lib/api-client';
import { copyText } from '@/lib/clipboard';
import { formatRelative, formatTimestamp } from '@/lib/dates';
import type { AgentDTO, ApiTokenDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

/** How the agent gets in: its tokens and the MCP/REST configuration. */
export function AgentConnection({
  agent,
  tokens,
  baseUrl,
}: {
  agent: AgentDTO;
  tokens: ApiTokenDTO[];
  baseUrl: string;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const blocked = blockedReason(agent);

  async function revokeToken(token: ApiTokenDTO) {
    setBusyId(token.id);
    try {
      await api.del(`/api/tokens/${token.id}`);
      toast.success(`Token ${token.tokenPrefix}… revocado`);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo revocar');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-3">
      {blocked && (
        <p role="status" className="rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
          {blocked}: la API rechaza sus tokens.
          {!agent.directAccess && ' Se autoriza en la pestaña Permisos.'}
        </p>
      )}

      <AgentPanel
        title="Tokens"
        description="Solo se ve el prefijo: el valor se muestra una vez al crearlo."
        action={
          agent.directAccess && (
            <NewTokenDialog
              agentId={agent.id}
              notePermissions={agent.notePermissions}
              baseUrl={baseUrl}
              onCreated={() => router.refresh()}
            />
          )
        }
      >
        {tokens.length === 0 ? (
          <PanelEmpty>
            {agent.directAccess
              ? 'Este agente no tiene tokens: sin uno no puede llamar a la API.'
              : 'Agente registrado sin acceso directo: no admite tokens.'}
          </PanelEmpty>
        ) : (
          <ul className="divide-y divide-border">
            {tokens.map((token) => {
              const revoked = token.revokedAt !== null;
              const live = isLiveToken(token);

              return (
                <li key={token.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2">
                  <code
                    className={cn('font-mono text-xs', !live && 'text-muted-foreground line-through')}
                  >
                    {token.tokenPrefix}…
                  </code>
                  <span className="text-xs">{token.name}</span>
                  <span className="text-[11px] text-muted-foreground">
                    {revoked
                      ? `Revocado ${formatRelative(token.revokedAt!)}`
                      : !live
                        ? `Caducado ${formatRelative(token.expiresAt!)}`
                        : token.expiresAt
                          ? `Caduca ${formatTimestamp(token.expiresAt)}`
                          : 'No caduca'}
                  </span>
                  <span className="ml-auto text-[11px] text-muted-foreground">
                    {token.lastUsedAt ? `Último uso ${formatRelative(token.lastUsedAt)}` : 'Sin usar'}
                  </span>
                  {!revoked && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-[11px] text-muted-foreground hover:text-destructive"
                      disabled={busyId === token.id}
                      onClick={() => void revokeToken(token)}
                    >
                      {busyId === token.id ? <Loader2 className="size-3.5 animate-spin" /> : 'Revocar'}
                    </Button>
                  )}
                  <details className="w-full text-[11px] text-muted-foreground">
                    <summary className="cursor-pointer">
                      {token.scopes.length === 1 ? '1 scope' : `${token.scopes.length} scopes`}
                    </summary>
                    <ul className="mt-1 flex flex-wrap gap-1">
                      {token.scopes.map((scope) => (
                        <li
                          key={scope}
                          className="rounded border border-border px-1 py-0.5 font-mono text-[10px]"
                          title={scopeLabel(scope)}
                        >
                          {scope}
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </AgentPanel>

      {agent.directAccess && <QuickStart baseUrl={baseUrl} />}
    </div>
  );
}

/** The three commands an agent needs to get started, ready to copy. */
function QuickStart({ baseUrl }: { baseUrl: string }) {
  const [copied, setCopied] = useState(false);
  const [mcpCopied, setMcpCopied] = useState(false);

  const snippet = [
    `export AD_TOKEN="agt_..."`,
    `# ¿Quién soy y qué tengo pendiente?`,
    `curl -s -H "Authorization: Bearer $AD_TOKEN" ${baseUrl}/api/v1/queue | jq`,
    `# Aceptar y reportar`,
    `curl -s -X PATCH -H "Authorization: Bearer $AD_TOKEN" -H 'Content-Type: application/json' \\`,
    `  -d '{"status":"in_progress"}' ${baseUrl}/api/v1/delegations/<id> | jq`,
  ].join('\n');

  const mcpConfig = JSON.stringify(
    {
      mcpServers: {
        agentdesk: {
          type: 'streamable-http',
          url: `${baseUrl}/api/mcp`,
          headers: {
            Authorization: 'Bearer agt_TU_TOKEN',
          },
        },
      },
    },
    null,
    2,
  );

  return (
    <section className="rounded-md border border-border bg-muted/30 p-3">
      <div className="mb-2 flex items-center gap-2">
        <Send className="size-3.5 text-muted-foreground" />
        <h2 className="text-xs font-medium">Cómo lo usa el agente</h2>
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto h-7 gap-1.5 px-2 text-[11px] text-muted-foreground"
          onClick={async () => {
            const ok = await copyText(snippet);
            setCopied(ok);
            toast[ok ? 'success' : 'error'](ok ? 'Comandos copiados' : 'No se pudo copiar');
          }}
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          Copiar
        </Button>
      </div>
      <pre className="overflow-x-auto text-[11px] leading-relaxed">
        <code className="font-mono">{snippet}</code>
      </pre>

      <div className="mt-3 border-t border-border pt-3">
        <div className="mb-2 flex items-center gap-2">
          <KeyRound className="size-3.5 text-muted-foreground" />
          <h3 className="text-xs font-medium">Conectar por MCP</h3>
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto h-7 gap-1.5 px-2 text-[11px] text-muted-foreground"
            onClick={async () => {
              const ok = await copyText(mcpConfig);
              setMcpCopied(ok);
              toast[ok ? 'success' : 'error'](ok ? 'Configuración MCP copiada' : 'No se pudo copiar');
            }}
          >
            {mcpCopied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            {mcpCopied ? 'Copiado' : 'Copiar configuración'}
          </Button>
        </div>
        <p className="mb-2 text-[11px] text-muted-foreground">
          Crea un token arriba y sustituye <code className="font-mono">agt_TU_TOKEN</code> por el
          valor que se mostrará una sola vez. También aparecerá la configuración completa al crear el token.
        </p>
        <pre className="max-h-40 overflow-auto rounded-md border border-border bg-background p-2 text-[10px] leading-relaxed">
          <code className="font-mono">{mcpConfig}</code>
        </pre>
      </div>
    </section>
  );
}
