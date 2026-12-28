import 'server-only';

/**
 * The only way routes, tools and runs move or propose a delegation.
 * `lib/domain/delegations.ts` stores; this decides.
 */
import { canTransition, isDelegationApproved, transitionProblem } from '@/lib/agent-flow/delegation';
import type { DelegationStatusValue } from '@/lib/constants';
import { getAgent } from '@/lib/domain/agents';
import { assertCanPropose, park, type Agent } from '@/lib/domain/authorization';
import { getDelegation, updateDelegationStatus } from '@/lib/domain/delegations';
import { conflict, forbidden, invalid } from '@/lib/domain/errors';
import type { ApprovalDTO, DelegationDTO, TaskDTO } from '@/lib/types';

export async function transitionDelegation(
  current: DelegationDTO,
  to: DelegationStatusValue,
  options: { approve?: boolean } = {},
): Promise<DelegationDTO> {
  const problem = options.approve ? null : transitionProblem(current, to);
  if (problem === 'invalid') {
    throw conflict(`Una delegación «${current.status}» no puede pasar a «${to}»`);
  }
  if (problem === 'unapproved') {
    throw forbidden('Esa delegación aún no la ha aprobado una persona');
  }
  if (current.status === to && !options.approve) return current;

  // `from` makes the write conditional: a decision taken meanwhile wins.
  const updated = await updateDelegationStatus(current.id, {
    status: to,
    approve: options.approve,
    from: current.status,
  });
  if (!updated) throw conflict('La delegación ha cambiado entretanto: vuelve a leerla');
  return updated;
}

/** The human clearing the gate, which only makes sense before work starts. */
export async function approveDelegation(current: DelegationDTO): Promise<DelegationDTO> {
  if (current.status !== 'pending') {
    throw conflict(`Solo se aprueba una delegación pendiente, y esta está «${current.status}»`);
  }
  return transitionDelegation(current, 'pending', { approve: true });
}

/** Before an agent opens a run that claims to belong to a delegation. */
export async function assertCanRunDelegation(id: string, agent: Agent): Promise<void> {
  const delegation = await getDelegation(id);
  if (!delegation) throw invalid('La delegación no existe');
  if (delegation.toAgentId !== agent.agentId) throw forbidden('Esa delegación no es tuya');
  if (!isDelegationApproved(delegation)) {
    throw forbidden('Esa delegación aún no la ha aprobado una persona');
  }
  if (delegation.status !== 'in_progress' && !canTransition(delegation.status, 'in_progress')) {
    throw conflict(`La delegación está «${delegation.status}»: no admite más trabajo`);
  }
}

/**
 * A run moving its delegation along. Silently does nothing when the move is not
 * allowed: a run that finishes late must not undo a person's cancellation.
 */
export async function followRun(id: string, to: DelegationStatusValue): Promise<void> {
  const delegation = await getDelegation(id);
  if (!delegation || delegation.status === to || transitionProblem(delegation, to)) return;
  await updateDelegationStatus(id, { status: to, from: delegation.status });
}

/** REST and MCP: an agent asks; the delegation exists only once approved. */
export async function proposeDelegation(
  agent: Agent,
  task: TaskDTO,
  input: {
    toAgentId: string;
    title: string;
    instructions?: string | null;
    summary?: string | null;
  },
): Promise<ApprovalDTO> {
  assertCanPropose(task, agent);

  const target = await getAgent(input.toAgentId);
  if (!target || target.status === 'archived') {
    throw invalid('El agente destino no existe o está archivado');
  }

  return park(agent, task, {
    operation: 'propose_delegation',
    risk: 'high',
    title: input.title,
    summary: input.summary ?? null,
    payload: {
      toAgentId: input.toAgentId,
      title: input.title,
      instructions: input.instructions ?? null,
      taskId: task.id,
    },
  });
}
