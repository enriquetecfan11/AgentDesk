import { HttpError, json, parseJson, route } from '@/lib/api/http';
import { requireAgent } from '@/lib/auth/agent';
import { parkedResult } from '@/lib/domain/authorization';
import { proposeDelegation } from '@/lib/domain/delegation-flow';
import { listDelegations } from '@/lib/domain/delegations';
import { getTask } from '@/lib/domain/tasks';
import type { DelegationStatusValue } from '@/lib/constants';
import { DELEGATION_STATUSES } from '@/lib/constants';
import { delegationCreateSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/delegations
 *
 * An agent sees the delegations addressed to it. `?actionable=true` narrows
 * them down to the ones it may actually start (pending or in progress, and not
 * held back by an approval gate).
 */
export async function GET(request: Request) {
  return route(async () => {
    const actor = await requireAgent(request, 'delegations:read');
    const params = new URL(request.url).searchParams;

    const requested = params.get('status');
    const statuses = requested
      ? (requested
          .split(',')
          .map((value) => value.trim())
          .filter((value): value is DelegationStatusValue =>
            (DELEGATION_STATUSES as readonly string[]).includes(value),
          ) as DelegationStatusValue[])
      : undefined;

    return json({
      delegations: await listDelegations({
        agentId: actor.agentId,
        statuses: statuses && statuses.length > 0 ? statuses : undefined,
        actionableOnly: params.get('actionable') === 'true',
      }),
    });
  });
}

/**
 * POST /api/v1/delegations
 *
 * Agents may only ask. The request lands in the human's approvals inbox (202)
 * and the delegation is created when they approve it. `taskId` is required:
 * it is what the approval hangs from. `requiresApproval` is ignored.
 */
export async function POST(request: Request) {
  return route(async () => {
    const actor = await requireAgent(request, 'delegations:write');
    const input = await parseJson(request, delegationCreateSchema);

    if (!input.taskId) throw new HttpError(422, 'Falta taskId: toda delegación de un agente va ligada a una tarea');
    const task = await getTask(input.taskId);
    if (!task) throw new HttpError(422, 'La tarea no existe');

    const approval = await proposeDelegation(actor, task, input);
    return json(parkedResult(approval), { status: 202 });
  });
}
