import { AGENT_STATUS_META } from '@/lib/constants';
import type { AgentDTO, ApiTokenDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

/**
 * Three different things that are easy to confuse: whether the agent is enabled
 * (`status`), whether it is authorised to call the API/MCP (`directAccess`) and
 * whether it holds a credential that is still valid. None of them says that
 * anything is connected right now.
 */

/** Neither revoked nor expired: the same test the API applies to a token. */
export function isLiveToken(token: ApiTokenDTO): boolean {
  if (token.revokedAt !== null) return false;
  return token.expiresAt === null || new Date(token.expiresAt).getTime() > Date.now();
}

/** Why the API would reject even a live token of this agent, if it would. */
export function blockedReason(agent: AgentDTO): string | null {
  if (agent.status === 'archived') return 'El agente está archivado';
  if (!agent.directAccess) return 'El agente no tiene acceso';
  return null;
}

export function StatusBadge({ status }: { status: AgentDTO['status'] }) {
  const meta = AGENT_STATUS_META[status];

  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className={cn('size-1.5 shrink-0 rounded-full', meta.dot)} aria-hidden />
      <span className={meta.text}>{meta.label}</span>
    </span>
  );
}

export function accessLabel(agent: AgentDTO): string {
  return agent.directAccess ? 'Con acceso MCP/API' : 'Sin acceso';
}

export function credentialLabel(agent: AgentDTO, live: number): string {
  if (live === 0) return 'Sin credenciales activas';
  const count = live === 1 ? '1 credencial activa' : `${live} credenciales activas`;
  return blockedReason(agent) ? `${count} (no utilizables)` : count;
}
