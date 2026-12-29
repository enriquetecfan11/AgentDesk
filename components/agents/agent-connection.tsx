'use client';

import { KeyRound, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';

import { AgentPanel, PanelEmpty } from '@/components/agents/agent-panel';
import { blockedReason, isLiveToken } from '@/components/agents/agent-state';
import { CodeBlock, mcpConfigFor, ROUTE_META, RoutePicker } from '@/components/agents/connection-parts';
import { NewTokenDialog } from '@/components/agents/token-dialog';
import { Button } from '@/components/ui/button';
import type { AgentEndpoint, AgentRoute } from '@/lib/agent-endpoints';
import { scopeLabel } from '@/lib/agent-token';
import { api } from '@/lib/api-client';
import { formatRelative, formatTimestamp } from '@/lib/dates';
import type { AgentDTO, ApiTokenDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

/** How the agent gets in: its tokens and the MCP/REST configuration. */
export function AgentConnection({
  agent,
  tokens,
  endpoints,
  currentUrl,
}: {
  agent: AgentDTO;
  tokens: ApiTokenDTO[];
  endpoints: AgentEndpoint[];
  /** Origin of this request: preselects the route the person is using. */
  currentUrl: string;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const blocked = blockedReason(agent);
  const [route, setRoute] = useState<AgentRoute>(
    () => (endpoints.find((item) => item.url === currentUrl) ?? endpoints[0]).route,
  );
  const endpoint = endpoints.find((item) => item.route === route) ?? endpoints[0];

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

      <AgentPanel title="Vía de conexión" description="Elige por dónde llegará el agente.">
        <div className="p-3">
          <RoutePicker endpoints={endpoints} value={endpoint.route} onChange={setRoute} />
        </div>
      </AgentPanel>

      <AgentPanel
        title="Credenciales"
        description="El valor de un token solo se ve al crearlo."
        action={
          agent.directAccess && (
            <NewTokenDialog
              agentId={agent.id}
              notePermissions={agent.notePermissions}
              endpoints={endpoints}
              initialRoute={endpoint.route}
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
                <li key={token.id} className="flex items-start gap-3 px-3 py-2.5">
                  <KeyRound className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <div className={cn('min-w-0 flex-1', !live && 'opacity-60')}>
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-xs font-medium">{token.name}</span>
                      <code className="font-mono text-[11px] text-muted-foreground">
                        {token.tokenPrefix}…
                      </code>
                      <span
                        className={cn(
                          'rounded-full border px-1.5 text-[10px]',
                          live
                            ? 'border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                            : 'border-border text-muted-foreground',
                        )}
                      >
                        {revoked ? 'Revocado' : live ? 'Activo' : 'Caducado'}
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {[
                        token.lastUsedAt
                          ? `Último uso ${formatRelative(token.lastUsedAt)}`
                          : 'Sin usar',
                        revoked
                          ? `Revocado ${formatRelative(token.revokedAt!)}`
                          : !token.expiresAt
                            ? 'No caduca'
                            : live
                              ? `Caduca ${formatTimestamp(token.expiresAt)}`
                              : `Caducó ${formatRelative(token.expiresAt)}`,
                      ].join(' · ')}
                    </p>
                    <details className="mt-1 text-[11px] text-muted-foreground">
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
                  </div>
                  {!revoked && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 px-2 text-[11px] text-muted-foreground hover:text-destructive"
                      disabled={busyId === token.id}
                      onClick={() => void revokeToken(token)}
                    >
                      {busyId === token.id ? <Loader2 className="size-3.5 animate-spin" /> : 'Revocar'}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </AgentPanel>

      {agent.directAccess && <QuickStart endpoint={endpoint} />}
    </div>
  );
}

/** What the agent's machine needs, for the chosen route. */
function QuickStart({ endpoint }: { endpoint: AgentEndpoint }) {
  const baseUrl = endpoint.url;
  const via = ROUTE_META[endpoint.route].label;

  const rest = [
    `export AD_TOKEN="agt_..."`,
    `# ¿Quién soy y qué tengo pendiente?`,
    `curl -s -H "Authorization: Bearer $AD_TOKEN" ${baseUrl}/api/v1/queue | jq`,
    `# Aceptar y reportar`,
    `curl -s -X PATCH -H "Authorization: Bearer $AD_TOKEN" -H 'Content-Type: application/json' \\`,
    `  -d '{"status":"in_progress"}' ${baseUrl}/api/v1/delegations/<id> | jq`,
  ].join('\n');

  return (
    <AgentPanel title="Configurar el agente" description={`Por ${via}`}>
      <ol className="space-y-4 p-3">
        <Step number={1} title="Comprueba que llega" text="Ejecútalo en la máquina del agente: debe responder «ok».">
          <CodeBlock title="Terminal" code={`curl -fsS ${baseUrl}/api/health`} />
        </Step>
        <Step number={2} title="Conecta por MCP" text="Sustituye agt_TU_TOKEN por el token. Al crear uno verás este bloque ya relleno.">
          <CodeBlock title="Configuración del cliente MCP" code={mcpConfigFor(baseUrl, 'agt_TU_TOKEN')} />
        </Step>
        <Step number={3} title="O usa la API REST" text="Para agentes sin cliente MCP.">
          <CodeBlock title="Terminal" code={rest} />
        </Step>
      </ol>
    </AgentPanel>
  );
}

function Step({
  number,
  title,
  text,
  children,
}: {
  number: number;
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <li className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-2.5 gap-y-2">
      <span className="flex size-5 items-center justify-center rounded-full border border-border text-[10px] font-medium text-muted-foreground">
        {number}
      </span>
      <div>
        <h3 className="text-xs font-medium">{title}</h3>
        <p className="text-[11px] text-muted-foreground">{text}</p>
      </div>
      <div className="col-span-2 min-w-0 sm:col-start-2 sm:col-span-1">{children}</div>
    </li>
  );
}
