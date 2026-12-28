import 'server-only';

/**
 * What an agent may touch, decided once for every door.
 *
 * REST v1 and MCP are adapters: they authenticate, parse and call in here.
 * Order matters and is the same everywhere:
 *
 *   1. ownership (403; never turned into an approval request),
 *   2. the autonomy gate (`lib/agent-flow/policy.ts`),
 *   3. a single-use approval, or a new one parked for a person.
 *
 * The human's routes do not pass through this module.
 */
import { holdsLease, isLeaseLive } from '@/lib/agent-flow/lease';
import { gate, RESERVED_OPERATIONS } from '@/lib/agent-flow/policy';
import {
  TERMINAL_RUN_STATUSES,
  type RunStatusValue,
  type TaskAutonomyValue,
} from '@/lib/constants';
import { logActivity } from '@/lib/domain/activity';
import { consumeApproval, createApproval } from '@/lib/domain/approvals';
import { hasActiveDelegation } from '@/lib/domain/delegations';
import { conflict, forbidden } from '@/lib/domain/errors';
import type { ApprovalDTO, TaskDTO } from '@/lib/types';

export type Agent = { agentId: string; agentName: string };

const activityActor = (agent: Agent) => ({
  type: 'agent' as const,
  id: agent.agentId,
  name: agent.agentName,
});

// ---------------------------------------------------------------------------
// Ownership
// ---------------------------------------------------------------------------

const isAssignee = (task: TaskDTO, agentId: string) =>
  task.assigneeType === 'agent' && task.assigneeId === agentId;

/** Nobody may act around another agent's live lease. */
export function assertNotHeldByOther(task: TaskDTO, agent: Agent): void {
  if (isLeaseLive(task) && task.claimedByAgentId !== agent.agentId) {
    throw forbidden('La tarea la tiene otro agente y su lease sigue vivo');
  }
}

/** Changing a task takes being its assignee or holding its lease. */
export function assertCanModifyTask(task: TaskDTO, agent: Agent): void {
  assertNotHeldByOther(task, agent);
  if (isAssignee(task, agent.agentId) || holdsLease(task, agent.agentId)) return;
  throw forbidden('La tarea no es tuya: necesitas tenerla asignada o reclamada');
}

/**
 * Asking a person is looser than changing: a free task may be proposed on,
 * since nothing happens until they say yes.
 */
export function assertCanPropose(task: TaskDTO, agent: Agent): void {
  assertNotHeldByOther(task, agent);
  if (!task.assigneeId || isAssignee(task, agent.agentId) || task.assigneeType === 'human') return;
  throw forbidden('La tarea está asignada a otro agente');
}

/** Claiming turns the claimer into the owner, so it is restricted up front. */
export async function assertCanClaim(task: TaskDTO, agent: Agent): Promise<void> {
  assertNotHeldByOther(task, agent);
  if (!task.assigneeId || isAssignee(task, agent.agentId)) return;
  if (await hasActiveDelegation(task.id, agent.agentId)) return;
  throw forbidden('No puedes reclamar una tarea asignada a otra persona o agente');
}

export function assertLease(task: TaskDTO, agent: Agent): void {
  if (holdsLease(task, agent.agentId)) return;
  throw forbidden('No tienes el lease de esta tarea: llama antes a claim_task');
}

// ---------------------------------------------------------------------------
// Fields an agent does not control
// ---------------------------------------------------------------------------

const AUTONOMY_RANK: Record<TaskAutonomyValue, number> = {
  suggest_only: 0,
  do_with_approval: 1,
  autonomous_low_risk: 2,
};

/** A new task may be as restricted as the agent likes, never less. */
export function assertAutonomyWithin(
  requested: TaskAutonomyValue | undefined,
  ceiling: TaskAutonomyValue = 'do_with_approval',
): void {
  if (requested && AUTONOMY_RANK[requested] > AUTONOMY_RANK[ceiling]) {
    throw forbidden('Un agente no puede ampliar su autonomía: eso lo decide una persona');
  }
}

/** Putting work in another agent's queue is delegating without asking. */
export function assertNotAssigningToOtherAgent(
  type: string | null | undefined,
  id: string | null | undefined,
  agent: Agent,
): void {
  if ((type ?? 'agent') === 'agent' && id && id !== agent.agentId) {
    throw forbidden('Para pasar trabajo a otro agente hace falta una delegación aprobada');
  }
}

type AgentPatch = {
  autonomy?: TaskAutonomyValue;
  assigneeType?: 'human' | 'agent' | null;
  assigneeId?: string | null;
};

/**
 * Checks an agent's edit and returns it without the fields that change nothing,
 * so that echoing a task back is still accepted.
 */
export function sanitizeTaskPatch<T extends AgentPatch>(task: TaskDTO, patch: T, agent: Agent): T {
  const clean = { ...patch };

  if (clean.autonomy !== undefined) {
    if (clean.autonomy !== task.autonomy) {
      throw forbidden('Un agente no puede cambiar la autonomía de una tarea');
    }
    delete clean.autonomy;
  }

  if (clean.assigneeType !== undefined || clean.assigneeId !== undefined) {
    const type = clean.assigneeType !== undefined ? clean.assigneeType : task.assigneeType;
    const id = clean.assigneeId !== undefined ? clean.assigneeId : task.assigneeId;
    const unchanged = type === task.assigneeType && id === task.assigneeId;

    // Keeping it or handing it back to a person. Leaving it unassigned would
    // put it up for grabs, which is delegation by another name.
    if (!unchanged && type !== 'human' && !(type === 'agent' && id === agent.agentId)) {
      throw forbidden('Solo puedes devolver la tarea a una persona o quedártela');
    }
  }

  return clean;
}

export function assertCanDeleteNote(
  note: { authorType: string; authorId: string | null },
  agent: Agent,
): void {
  if (note.authorType === 'agent' && note.authorId === agent.agentId) return;
  throw forbidden('Un agente solo puede borrar las notas que ha escrito él');
}

export function assertOwnRun(run: { agentId: string }, agent: Agent): void {
  if (run.agentId !== agent.agentId) throw forbidden('Este run no es de este agente');
}

/** A finished run stays finished: reopening it would reopen its delegation. */
export function assertRunStatusChange(run: { status: RunStatusValue }, next?: RunStatusValue): void {
  if (next && next !== run.status && TERMINAL_RUN_STATUSES.includes(run.status)) {
    throw conflict('El run ya está cerrado: abre otro');
  }
}

// ---------------------------------------------------------------------------
// The gate
// ---------------------------------------------------------------------------

export type ActionRequest = {
  /** Catalogue entry that decides the risk. */
  action: string;
  /** What gets stored on the approval. Defaults to `action`. */
  operation?: string;
  title: string;
  summary?: string | null;
  /** The exact arguments. An approval only covers these. */
  payload: Record<string, unknown>;
};

export type Authorization =
  | { parked: ApprovalDTO }
  | { parked: null; approved: boolean; notice: boolean; reason: string };

/**
 * Decides whether an action runs now. When it answers `approved: true` the
 * approval has already been spent: the caller must go on to execute it.
 */
export async function authorizeAction(
  agent: Agent,
  task: TaskDTO,
  request: ActionRequest,
): Promise<Authorization> {
  const decision = gate(request.action, task.autonomy);
  const operation = request.operation ?? request.action;

  if (decision.effect === 'allow') {
    return { parked: null, approved: false, notice: false, reason: decision.reason };
  }

  if (decision.effect === 'notice') {
    await logActivity({
      actor: activityActor(agent),
      action: 'agent.notice',
      entityType: 'task',
      entityId: task.id,
      meta: {
        notice: true,
        tool: operation,
        risk: decision.risk,
        reason: decision.reason,
        title: request.title,
        payload: request.payload,
      },
    });
    return { parked: null, approved: false, notice: true, reason: decision.reason };
  }

  const spent = await consumeApproval({
    agentId: agent.agentId,
    taskId: task.id,
    tool: operation,
    payload: request.payload,
  });
  if (spent) return { parked: null, approved: true, notice: false, reason: 'Aprobado' };

  return {
    parked: await park(agent, task, {
      ...request,
      operation,
      risk: decision.risk,
      summary: request.summary ?? decision.reason,
    }),
  };
}

export async function park(
  agent: Agent,
  task: TaskDTO,
  request: Omit<ActionRequest, 'action'> & {
    operation: string;
    risk: 'low' | 'medium' | 'high';
    runId?: string | null;
    idempotencyKey?: string | null;
  },
): Promise<ApprovalDTO> {
  const approval = await createApproval({
    taskId: task.id,
    agentId: agent.agentId,
    tool: request.operation,
    risk: request.risk,
    title: request.title,
    summary: request.summary ?? null,
    payload: request.payload,
    runId: request.runId ?? null,
    idempotencyKey: request.idempotencyKey ?? null,
  });

  await logActivity({
    actor: activityActor(agent),
    action: 'approval.requested',
    entityType: 'approval',
    entityId: approval.id,
    meta: {
      taskId: task.id,
      tool: approval.tool,
      risk: approval.risk,
      title: approval.title,
      autonomy: task.autonomy,
    },
  });

  return approval;
}

/**
 * `request_approval` is for what the agent does outside AgentDesk. Letting it
 * use an internal name would let an invented title obtain a real permission.
 */
export function assertExternalTool(tool: string): void {
  if (RESERVED_OPERATIONS.includes(tool.toLowerCase())) {
    throw forbidden(`«${tool}» es una operación de AgentDesk: llama a su herramienta`);
  }
}

/** What a parked call tells the agent, on either door. */
export function parkedResult(approval: ApprovalDTO) {
  return {
    status: 'pending_approval',
    approvalId: approval.id,
    tool: approval.tool,
    risk: approval.risk,
    expiresAt: approval.expiresAt,
    payload: approval.payload,
    message:
      'No se ha ejecutado nada: queda en pausa hasta que una persona lo decida en la web. ' +
      'Si lo aprueba, repite exactamente la misma llamada (con payloadEdited si lo cambió); ' +
      'vale una sola vez. Las delegaciones se crean solas al aprobarlas.',
  };
}
