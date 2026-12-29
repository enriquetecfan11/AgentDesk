'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { toast } from 'sonner';

import { AgentActivity, isOpenDelegation, RunList } from '@/components/agents/agent-activity';
import { AgentConnection } from '@/components/agents/agent-connection';
import { AgentPanel, PanelEmpty } from '@/components/agents/agent-panel';
import { AgentRequests } from '@/components/agents/agent-requests';
import { AgentSettings } from '@/components/agents/agent-settings';
import {
  accessLabel,
  credentialLabel,
  isLiveToken,
  StatusBadge,
} from '@/components/agents/agent-state';
import { DelegateDialog, type DelegateTask } from '@/components/agents/delegate-dialog';
import { NotePermissions } from '@/components/agents/note-permissions';
import { Switch } from '@/components/ui/switch';
import type { AgentEndpoint } from '@/lib/agent-endpoints';
import { scopeLabel } from '@/lib/agent-token';
import { api } from '@/lib/api-client';
import { AGENT_TABS, type AgentTab } from '@/lib/agent-tabs';
import { DELEGATION_STATUS_META } from '@/lib/constants';
import { formatRelative, formatTimestamp } from '@/lib/dates';
import type { AgentDTO, AgentGroupDTO, ApiTokenDTO, DelegationDTO, McpRequestDTO, RunDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

const TAB_LABELS: Record<AgentTab, string> = {
  resumen: 'Resumen',
  conexion: 'Conexión',
  permisos: 'Permisos',
  actividad: 'Actividad',
  ajustes: 'Ajustes',
};

export function AgentDetail({
  agent,
  groups,
  tokens,
  delegations,
  runs,
  requests,
  tasks,
  baseUrl,
  endpoints,
  initialTab,
}: {
  agent: AgentDTO;
  groups: AgentGroupDTO[];
  tokens: ApiTokenDTO[];
  delegations: DelegationDTO[];
  runs: RunDTO[];
  requests: McpRequestDTO[];
  tasks: DelegateTask[];
  baseUrl: string;
  endpoints: AgentEndpoint[];
  initialTab: AgentTab;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<AgentTab>(initialTab);
  const [savingAccess, setSavingAccess] = useState(false);

  const liveTokens = tokens.filter(isLiveToken);
  const group = groups.find((item) => item.id === agent.groupId)?.name ?? 'Sin grupo';
  const openDelegations = delegations.filter(isOpenDelegation);

  function show(next: AgentTab) {
    setTab(next);
    window.history.replaceState(null, '', `/agents/${agent.id}?tab=${next}`);
  }

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = AGENT_TABS[(AGENT_TABS.indexOf(tab) + step + AGENT_TABS.length) % AGENT_TABS.length];
    show(next);
    event.currentTarget.querySelector<HTMLButtonElement>(`#agent-tab-${next}`)?.focus();
  }

  async function changeAccess(directAccess: boolean) {
    setSavingAccess(true);
    try {
      await api.patch(`/api/agents/${agent.id}`, { directAccess });
      toast.success(directAccess ? 'Acceso autorizado' : 'Acceso retirado');
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo cambiar el acceso');
    } finally {
      setSavingAccess(false);
    }
  }

  // Panels stay mounted so that switching tabs never drops an unsaved edit.
  const panel = (id: AgentTab, content: ReactNode) => (
    <div
      role="tabpanel"
      id={`agent-panel-${id}`}
      aria-labelledby={`agent-tab-${id}`}
      hidden={tab !== id}
      className="space-y-3"
    >
      {content}
    </div>
  );

  return (
    <div className="mx-auto max-w-4xl space-y-3 px-3 py-4 md:px-5">
      <Link
        href="/agents"
        className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        Agentes
      </Link>

      <header className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold tracking-tight">{agent.name}</h1>
          <p className="text-2xs text-muted-foreground">
            {[group, agent.platform].filter(Boolean).join(' · ')}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-muted-foreground">
            <StatusBadge status={agent.status} />
            <span>{accessLabel(agent)}</span>
            <span>{credentialLabel(agent, liveTokens.length)}</span>
          </p>
        </div>
        <DelegateDialog
          agentId={agent.id}
          agentName={agent.name}
          tasks={tasks}
          onCreated={() => router.refresh()}
        />
      </header>

      <div
        role="tablist"
        aria-label="Secciones del agente"
        onKeyDown={move}
        className="flex gap-0.5 overflow-x-auto border-b border-border pb-1"
      >
        {AGENT_TABS.map((id) => (
          <button
            key={id}
            id={`agent-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls={`agent-panel-${id}`}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => show(id)}
            className={cn(
              'h-9 shrink-0 rounded-md px-3 text-xs text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground sm:h-8',
              tab === id && 'bg-muted font-medium text-foreground',
            )}
          >
            {TAB_LABELS[id]}
          </button>
        ))}
      </div>

      {panel(
        'resumen',
        <>
          <AgentPanel title="Ficha">
            <div className="space-y-3 p-3">
              <p className={cn('break-words text-sm', !agent.description && 'text-muted-foreground')}>
                {agent.description ?? 'Sin descripción'}
              </p>
              {agent.capabilities.length > 0 && (
                <ul className="flex flex-wrap gap-1">
                  {agent.capabilities.map((capability) => (
                    <li
                      key={capability}
                      className="rounded-full border border-border px-2 py-0.5 text-2xs text-muted-foreground"
                    >
                      {capability}
                    </li>
                  ))}
                </ul>
              )}
              <dl className="grid gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
                <Fact label="Ecosistema">{group}</Fact>
                <Fact label="Plataforma">{agent.platform ?? '—'}</Fact>
                <Fact label="Agente">
                  <StatusBadge status={agent.status} />
                </Fact>
                <Fact label="Acceso">{accessLabel(agent)}</Fact>
                <Fact label="Credenciales">{credentialLabel(agent, liveTokens.length)}</Fact>
                <Fact label="Último run">
                  {agent.lastRunAt ? formatTimestamp(agent.lastRunAt) : 'Ninguno'}
                </Fact>
                <Fact label="Delegaciones abiertas">{agent.openDelegations}</Fact>
                <Fact label="Runs activos">{agent.activeRuns}</Fact>
              </dl>
            </div>
          </AgentPanel>

          {openDelegations.length > 0 && (
            <AgentPanel title="Delegaciones abiertas" action={<TabLink onClick={() => show('actividad')} />}>
              <ul className="divide-y divide-border">
                {openDelegations.slice(0, 3).map((delegation) => (
                  <li key={delegation.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-xs">
                    <span className="min-w-0 flex-1 truncate">{delegation.title}</span>
                    <span className={DELEGATION_STATUS_META[delegation.status].text}>
                      {DELEGATION_STATUS_META[delegation.status].label}
                    </span>
                    <span className="text-2xs text-muted-foreground">
                      {formatRelative(delegation.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            </AgentPanel>
          )}

          <AgentPanel title="Últimos runs" action={<TabLink onClick={() => show('actividad')} />}>
            <RunList runs={runs.slice(0, 3)} />
          </AgentPanel>
        </>,
      )}

      {panel('conexion', <AgentConnection agent={agent} tokens={tokens} endpoints={endpoints} currentUrl={baseUrl} />)}

      {panel(
        'permisos',
        <>
          <AgentPanel title="Acceso">
            <div className="flex items-center justify-between gap-3 p-3">
              <div>
                <label htmlFor="agent-access" className="text-xs font-medium">
                  Acceso directo (MCP/API)
                </label>
                <p className="text-2xs text-muted-foreground">
                  Sin él, el agente queda solo registrado y sus tokens no funcionan.
                </p>
              </div>
              <Switch
                id="agent-access"
                checked={agent.directAccess}
                disabled={savingAccess}
                onCheckedChange={(value) => void changeAccess(value)}
              />
            </div>
          </AgentPanel>

          {agent.directAccess && (
            <NotePermissions
              key={agent.notePermissions.join()}
              agentId={agent.id}
              granted={agent.notePermissions}
              onSaved={() => router.refresh()}
            />
          )}

          <AgentPanel
            title="Scopes por token"
            description="Se eligen al crear el token."
            action={<TabLink label="Gestionar tokens" onClick={() => show('conexion')} />}
          >
            {liveTokens.length === 0 ? (
              <PanelEmpty>Ningún token activo.</PanelEmpty>
            ) : (
              <ul className="divide-y divide-border">
                {liveTokens.map((token) => (
                  <li key={token.id} className="space-y-1 px-3 py-2 text-xs">
                    <p>
                      {token.name}{' '}
                      <code className="font-mono text-muted-foreground">{token.tokenPrefix}…</code>
                    </p>
                    <ul className="flex flex-wrap gap-1">
                      {token.scopes.map((scope) => (
                        <li
                          key={scope}
                          className="rounded-sm border border-border px-1.5 py-0.5 text-2xs text-muted-foreground"
                          title={scope}
                        >
                          {scopeLabel(scope)}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </AgentPanel>
        </>,
      )}

      {panel(
        'actividad',
        <>
          <AgentActivity agent={agent} delegations={delegations} runs={runs} />
          <AgentRequests requests={requests} />
        </>,
      )}

      {panel('ajustes', <AgentSettings agent={agent} groups={groups} />)}
    </div>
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

function TabLink({ label = 'Ver todo', onClick }: { label?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="text-2xs text-muted-foreground hover:text-foreground"
      onClick={onClick}
    >
      {label}
    </button>
  );
}
