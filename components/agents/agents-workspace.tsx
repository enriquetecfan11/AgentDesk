'use client';

import { Bot, MoreHorizontal, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import {
  accessLabel,
  credentialLabel,
  StatusBadge,
} from '@/components/agents/agent-state';
import { DelegateDialog, type DelegateTask } from '@/components/agents/delegate-dialog';
import { GroupsDialog } from '@/components/agents/groups-dialog';
import { NewAgentDialog } from '@/components/agents/new-agent-dialog';
import { FilterSelect } from '@/components/notes/filter-select';
import { Section } from '@/components/notes/section';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { AGENT_STATUS_META } from '@/lib/constants';
import { formatTimestamp } from '@/lib/dates';
import type { AgentDTO, AgentGroupDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

const UNGROUPED = 'none';
const STATUSES = Object.keys(AGENT_STATUS_META) as AgentDTO['status'][];

/** Agents by ecosystem: who exists, what they may do and whether anything is waiting. */
export function AgentsWorkspace({
  initialAgents,
  groups,
  liveTokens,
  tasks,
}: {
  initialAgents: AgentDTO[];
  groups: AgentGroupDTO[];
  /** Tokens neither revoked nor expired, per agent id. */
  liveTokens: Record<string, number>;
  tasks: DelegateTask[];
}) {
  const router = useRouter();

  const [agents, setAgents] = useState(initialAgents);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<AgentDTO['status'] | null>(null);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [access, setAccess] = useState<string | null>(null);
  const [credentials, setCredentials] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [delegating, setDelegating] = useState<AgentDTO | null>(null);

  useEffect(() => setAgents(initialAgents), [initialAgents]);

  const live = (agent: AgentDTO) => liveTokens[agent.id] ?? 0;
  const groupOf = (agent: AgentDTO) =>
    groups.some((group) => group.id === agent.groupId) ? agent.groupId! : UNGROUPED;

  // Everything but the status, so its counters say what each choice would show.
  const matching = useMemo(() => {
    const needle = query.trim().toLowerCase();

    return agents.filter((agent) => {
      if (
        needle &&
        !agent.name.toLowerCase().includes(needle) &&
        !(agent.description ?? '').toLowerCase().includes(needle) &&
        !(agent.platform ?? '').toLowerCase().includes(needle) &&
        !agent.capabilities.some((capability) => capability.toLowerCase().includes(needle))
      ) {
        return false;
      }
      const group = groups.some((item) => item.id === agent.groupId) ? agent.groupId : UNGROUPED;
      if (groupId && group !== groupId) return false;
      if (access && agent.directAccess !== (access === 'yes')) return false;
      if (credentials && (liveTokens[agent.id] ?? 0) > 0 !== (credentials === 'yes')) return false;
      return true;
    });
  }, [agents, groups, liveTokens, query, groupId, access, credentials]);

  const filtered = status ? matching.filter((agent) => agent.status === status) : matching;
  const filtering = Boolean(query.trim() || status || groupId || access || credentials);

  // While filtering, folders without a match are noise; otherwise every group shows.
  const sections = [...groups, { id: UNGROUPED, name: 'Sin grupo' }]
    .map((group) => ({
      id: group.id,
      name: group.name,
      agents: filtered.filter((agent) => groupOf(agent) === group.id),
    }))
    .filter((section) => section.agents.length > 0 || (!filtering && section.id !== UNGROUPED));

  const openDelegations = agents.reduce((total, agent) => total + agent.openDelegations, 0);
  const summary = [
    `${agents.length} en total`,
    `${agents.filter((agent) => agent.status === 'active').length} activos`,
    `${agents.filter((agent) => agent.directAccess).length} con acceso`,
    `${agents.filter((agent) => live(agent) > 0).length} con credenciales activas`,
    openDelegations > 0 ? `${openDelegations} delegaciones abiertas` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  function clear() {
    setQuery('');
    setStatus(null);
    setGroupId(null);
    setAccess(null);
    setCredentials(null);
  }

  async function changeStatus(agent: AgentDTO, next: AgentDTO['status']) {
    try {
      await api.patch(`/api/agents/${agent.id}`, { status: next });
      toast.success(`${agent.name}: ${AGENT_STATUS_META[next].label}`);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo cambiar el estado');
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-3 py-4 md:px-5">
      <header className="mb-3 flex flex-wrap items-center gap-2">
        <div className="min-w-0">
          <h1 className="text-base font-semibold tracking-tight">Agentes</h1>
          <p className="text-[11px] text-muted-foreground">
            {agents.length === 0 ? 'Ninguno todavía' : summary}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <GroupsDialog groups={groups} agents={agents} onChanged={() => router.refresh()} />
          <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={() => setCreating(true)}>
            <Plus className="size-3.5" />
            Nuevo agente
          </Button>
        </div>
      </header>

      <div className="space-y-2 border-y border-border py-2">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar agentes…"
              aria-label="Buscar agentes"
              className="h-9 pl-7 text-xs sm:h-8"
            />
          </div>
          <div
            role="group"
            aria-label="Filtrar por estado"
            className="flex gap-px overflow-x-auto rounded-md border border-border p-px"
          >
            {[null, ...STATUSES].map((value) => (
              <button
                key={value ?? 'all'}
                type="button"
                aria-pressed={status === value}
                onClick={() => setStatus(value)}
                className={cn(
                  'flex-1 whitespace-nowrap rounded px-2 py-1 text-[11px] transition-colors',
                  status === value ? 'bg-muted font-medium' : 'text-muted-foreground hover:bg-muted/60',
                )}
              >
                {value ? AGENT_STATUS_META[value].label : 'Todos'}{' '}
                <span className="tabular-nums opacity-70">
                  {value ? matching.filter((agent) => agent.status === value).length : matching.length}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
          <FilterSelect
            label="Ecosistema"
            empty="Todos"
            value={groupId}
            options={[
              ...groups.map((group) => ({ value: group.id, label: group.name })),
              { value: UNGROUPED, label: 'Sin grupo' },
            ]}
            onChange={setGroupId}
          />
          <FilterSelect
            label="Acceso"
            empty="Cualquiera"
            value={access}
            options={[
              { value: 'yes', label: 'Con acceso MCP/API' },
              { value: 'no', label: 'Sin acceso' },
            ]}
            onChange={setAccess}
          />
          <FilterSelect
            label="Credenciales"
            empty="Cualquiera"
            value={credentials}
            options={[
              { value: 'yes', label: 'Con credenciales activas' },
              { value: 'no', label: 'Sin credenciales activas' },
            ]}
            onChange={setCredentials}
          />
          {filtering && (
            <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={clear}>
              Limpiar
            </Button>
          )}
        </div>
      </div>

      {sections.length === 0 ? (
        <EmptyAgents hasAgents={agents.length > 0} />
      ) : (
        <div className="space-y-3 py-3">
          {sections.map((section) => (
            <Section
              key={section.id}
              id={`agents-${section.id}`}
              title={`${section.name} · ${section.agents.length}`}
            >
              {section.agents.length === 0 ? (
                <p className="px-2 text-[11px] text-muted-foreground">Grupo vacío.</p>
              ) : (
                <ul className="divide-y divide-border overflow-hidden rounded-md border border-border">
                  {section.agents.map((agent) => (
                    <li key={agent.id} className="flex items-center gap-1 pr-1 hover:bg-muted/50">
                      <Link
                        href={`/agents/${agent.id}`}
                        className="grid min-w-0 flex-1 gap-x-3 gap-y-0.5 px-3 py-2 text-[11px] text-muted-foreground md:grid-cols-[minmax(0,1.4fr)_5.5rem_minmax(0,1.3fr)_minmax(0,1fr)] md:items-center"
                      >
                        <span className="min-w-0">
                          <span
                            className={cn(
                              'block truncate text-sm font-medium text-foreground',
                              agent.status === 'archived' && 'text-muted-foreground',
                            )}
                          >
                            {agent.name}
                          </span>
                          {(agent.platform || agent.capabilities.length > 0) && (
                            <span className="block truncate">
                              {[agent.platform, agent.capabilities.join(', ')]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          )}
                        </span>
                        <StatusBadge status={agent.status} />
                        <span className="min-w-0">
                          <span className="block truncate">{accessLabel(agent)}</span>
                          <span className="block truncate">{credentialLabel(agent, live(agent))}</span>
                        </span>
                        <span className="flex flex-wrap gap-x-2 md:justify-end">
                          {agent.openDelegations > 0 && (
                            <span className="text-amber-600 dark:text-amber-500">
                              {agent.openDelegations === 1
                                ? '1 delegación abierta'
                                : `${agent.openDelegations} delegaciones abiertas`}
                            </span>
                          )}
                          {agent.activeRuns > 0 && (
                            <span className="text-emerald-600 dark:text-emerald-500">
                              {agent.activeRuns === 1 ? '1 run activo' : `${agent.activeRuns} runs activos`}
                            </span>
                          )}
                          <span>
                            {agent.lastRunAt
                              ? `Último run ${formatTimestamp(agent.lastRunAt)}`
                              : 'Sin runs'}
                          </span>
                        </span>
                      </Link>

                      <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-9 shrink-0 text-muted-foreground md:size-8"
                            aria-label={`Acciones de ${agent.name}`}
                          >
                            <MoreHorizontal className="size-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          <DropdownMenuItem asChild>
                            <Link href={`/agents/${agent.id}`}>Abrir ficha</Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem asChild>
                            <Link href={`/agents/${agent.id}?tab=conexion`}>Conexión y tokens</Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setDelegating(agent)}>
                            Delegar…
                          </DropdownMenuItem>
                          <DropdownMenuItem asChild>
                            <Link href={`/agents/${agent.id}?tab=actividad`}>Actividad</Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem asChild>
                            <Link href={`/runs?agentId=${agent.id}`}>Ver runs</Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem asChild>
                            <Link href={`/approvals?agentId=${agent.id}&estado=all`}>
                              Ver aprobaciones
                            </Link>
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          {agent.status !== 'archived' && (
                            <DropdownMenuItem
                              onSelect={() =>
                                void changeStatus(agent, agent.status === 'active' ? 'paused' : 'active')
                              }
                            >
                              {agent.status === 'active' ? 'Pausar' : 'Activar'}
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem
                            onSelect={() =>
                              void changeStatus(agent, agent.status === 'archived' ? 'active' : 'archived')
                            }
                          >
                            {agent.status === 'archived' ? 'Restaurar' : 'Archivar'}
                          </DropdownMenuItem>
                          <DropdownMenuItem asChild>
                            <Link href={`/agents/${agent.id}?tab=ajustes`}>Editar</Link>
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          ))}
        </div>
      )}

      <NewAgentDialog
        open={creating}
        onOpenChange={setCreating}
        groups={groups}
        onCreated={() => router.refresh()}
      />

      {delegating && (
        <DelegateDialog
          key={delegating.id}
          agentId={delegating.id}
          agentName={delegating.name}
          tasks={tasks}
          open
          onOpenChange={(open) => !open && setDelegating(null)}
          onCreated={() => router.refresh()}
        />
      )}
    </div>
  );
}

function EmptyAgents({ hasAgents }: { hasAgents: boolean }) {
  return (
    <div className="my-3 grid place-items-center rounded-md border border-dashed border-border px-6 py-14 text-center">
      <div className="max-w-md space-y-2">
        <Bot className="mx-auto size-5 text-muted-foreground" />
        <h2 className="text-sm font-medium">
          {hasAgents ? 'Ninguno coincide' : 'Todavía no hay agentes'}
        </h2>
        <p className="text-xs text-muted-foreground">
          {hasAgents ? (
            'Cambia o limpia los filtros.'
          ) : (
            <>
              Un agente es una identidad con su propio token y sus scopes. Con él llama a{' '}
              <code className="font-mono">/api/v1/queue</code> para ver qué tiene pendiente y
              reporta el trabajo en <code className="font-mono">/api/v1/runs</code>.
            </>
          )}
        </p>
      </div>
    </div>
  );
}
