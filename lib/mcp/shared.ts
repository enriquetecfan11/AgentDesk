import 'server-only';

import type { ZodType } from 'zod';

import type { McpToolName } from '@/lib/agent-flow/policy';
import { hasScope, type AgentScope } from '@/lib/agent-token';
import type { AgentActor } from '@/lib/auth/agent';
import { assertNotHeldByOther, assertOwnRun } from '@/lib/domain/authorization';
import type { ErrorCode } from '@/lib/domain/errors';
import { createRun, getRun, listRuns } from '@/lib/domain/runs';
import { getTask } from '@/lib/domain/tasks';
import type { RunDTO, TaskDTO } from '@/lib/types';

/**
 * The plumbing every MCP tool shares: scopes, the approval gate, the lease
 * check and the one run per task.
 *
 * Tools call the domain layer directly. There is no HTTP hop to `/api/v1` any
 * more — the old stdio server had to make one because it ran in a different
 * process, and keeping it would mean a request that authenticates twice and
 * loses its error detail in translation.
 */

export type ToolContext = { actor: AgentActor };

export type ToolDefinition = {
  name: string;
  description: string;
  /** JSON Schema, by hand. The real validation is the zod `schema` below. */
  inputSchema: Record<string, unknown>;
  schema: ZodType<never> | ZodType<unknown>;
  /**
   * Which policy entry gates this tool.
   *
   * Null means "no gate": reads and narration. Everything that can change the
   * work names an entry, including the older workspace tools — otherwise
   * `update_task` would be a way around `update_task_status`, and a gate with
   * a way around it is decoration.
   */
  gatedAs: McpToolName | null;
  /** Any one of them is enough to call the tool. */
  scope: AgentScope | AgentScope[];
  /** JSON without indentation, for tools that can return a lot. */
  compact?: boolean;
  run: (ctx: ToolContext, args: never) => Promise<unknown>;
};

/** A tool that could not do its job. Rendered as `isError: true` text. */
export class ToolError extends Error {
  constructor(
    message: string,
    readonly code: ErrorCode = 'invalid',
    readonly details: unknown = null,
  ) {
    super(message);
    this.name = 'ToolError';
  }
}

export function requireScope(actor: AgentActor, scope: AgentScope | AgentScope[]): void {
  const accepted = [scope].flat();
  if (!accepted.some((candidate) => hasScope(actor.scopes, candidate))) {
    // Same wording as the API's 403, so an operator searching for the message
    // finds one answer rather than two.
    throw new ToolError(`El token no tiene el scope ${accepted.join(' o ')}`, 'missing_scope', {
      scopes: accepted,
    });
  }
}

export function parseArgs<T>(schema: ZodType<T>, args: unknown): T {
  const parsed = schema.safeParse(args);
  if (parsed.success) return parsed.data;

  const issues = parsed.error.issues.map((issue) => ({
    field: issue.path.join('.') || '(raíz)',
    message: issue.message,
  }));
  const detail = issues.map((issue) => `${issue.field}: ${issue.message}`).join('; ');

  throw new ToolError(
    `Argumentos inválidos — ${detail}`,
    issues.some((issue) => issue.field === 'expectedRevision') ? 'revision_required' : 'invalid',
    issues,
  );
}

export async function loadTask(taskId: string): Promise<TaskDTO> {
  const task = await getTask(taskId);
  if (!task) throw new ToolError(`No existe la tarea ${taskId}`);
  return task;
}

/**
 * The run this agent is writing for this task, opening one if there is none.
 *
 * This is what "one run per task" rests on: the lease means only one agent is
 * working the task, and this means that agent keeps appending to the same run
 * instead of opening a fresh one on every cron pass.
 */
export async function runForTask(taskId: string, actor: AgentActor): Promise<RunDTO> {
  const open = await listRuns({
    agentId: actor.agentId,
    taskId,
    statuses: ['queued', 'running'],
    limit: 1,
  });

  if (open[0]) return open[0];

  assertNotHeldByOther(await loadTask(taskId), actor);
  return createRun({ agentId: actor.agentId, taskId, status: 'running' });
}

/** A run named by id has to be the caller's own. */
export async function ownRun(runId: string, actor: AgentActor): Promise<RunDTO> {
  const run = await getRun(runId);
  if (!run) throw new ToolError(`No existe el run ${runId}`);
  assertOwnRun(run, actor);
  return run;
}

/**
 * The run an artifact goes to, having checked everything the call points at.
 */
export async function artifactRunId(
  target: { runId?: string | null; taskId?: string | null },
  actor: AgentActor,
): Promise<string | null> {
  if (target.taskId) assertNotHeldByOther(await loadTask(target.taskId), actor);
  if (target.runId) return (await ownRun(target.runId, actor)).id;
  return target.taskId ? (await runForTask(target.taskId, actor)).id : null;
}

/** Trims a task down to what an agent actually needs to decide what to do. */
export function taskBrief(task: TaskDTO) {
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    status: task.status,
    priority: task.priority,
    autonomy: task.autonomy,
    projectId: task.projectId,
    project: task.project?.name ?? null,
    parentTaskId: task.parentTaskId,
    labels: task.labels.map((label) => label.name),
    dueDate: task.dueDate,
    dueTime: task.dueTime,
    assigneeType: task.assigneeType,
    assigneeId: task.assigneeId,
    claimedByAgentId: task.claimedByAgentId,
    leaseExpiresAt: task.leaseExpiresAt,
    leaseSecondsLeft: task.leaseSecondsLeft,
    // Worth showing an agent: a task it keeps taking and dropping is a loop it
    // is in, and nothing else in the payload would tell it so.
    claimCount: task.claimCount,
    subtaskTotal: task.subtaskTotal,
    subtaskDone: task.subtaskDone,
  };
}
