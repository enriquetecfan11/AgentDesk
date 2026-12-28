/**
 * The delegation state machine. Pure, like the rest of `lib/agent-flow`.
 */
import type { DelegationStatusValue } from '@/lib/constants';

const TRANSITIONS: Record<DelegationStatusValue, readonly DelegationStatusValue[]> = {
  pending: ['accepted', 'in_progress', 'failed', 'rejected', 'cancelled'],
  accepted: ['in_progress', 'failed', 'rejected', 'cancelled'],
  in_progress: ['completed', 'failed', 'cancelled'],
  // Failing and then succeeding is normal for an agent.
  failed: ['in_progress', 'cancelled'],
  completed: [],
  rejected: [],
  cancelled: [],
};

/** What may still happen to a delegation nobody has approved. */
const WITHOUT_APPROVAL: readonly DelegationStatusValue[] = ['rejected', 'cancelled'];

export type DelegationGate = {
  fromType: string;
  requiresApproval: boolean;
  approvedAt: Date | string | null;
};

/**
 * Approved means a person said yes: they approved it, or they created it
 * without asking to be asked. A row an agent created on its own never counts.
 */
export function isDelegationApproved(delegation: DelegationGate): boolean {
  if (delegation.approvedAt) return true;
  return delegation.fromType === 'human' && !delegation.requiresApproval;
}

export function canTransition(from: DelegationStatusValue, to: DelegationStatusValue): boolean {
  return TRANSITIONS[from].includes(to);
}

export type TransitionProblem = 'invalid' | 'unapproved' | null;

export function transitionProblem(
  delegation: DelegationGate & { status: DelegationStatusValue },
  to: DelegationStatusValue,
): TransitionProblem {
  // Saying the same thing twice is harmless, and agents do.
  if (delegation.status === to) return null;
  if (!canTransition(delegation.status, to)) return 'invalid';
  if (!WITHOUT_APPROVAL.includes(to) && !isDelegationApproved(delegation)) return 'unapproved';
  return null;
}
