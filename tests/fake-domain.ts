/**
 * In-memory stand-in for the data layer.
 *
 * The tests drive the real route handlers, MCP tools and authorisation policy;
 * only the modules that talk to Postgres are replaced. What this cannot prove
 * is the SQL itself: `scripts/smoke.sh` covers that against a real database.
 */
import { isDeepStrictEqual } from 'node:util';

export const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const HUMAN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

export const ALL_SCOPES = [
  'tasks:read',
  'tasks:write',
  'delegations:read',
  'delegations:write',
  'runs:read',
  'runs:write',
  'notes:read:all',
  'notes:create',
  'notes:update:own',
];

export function actor(agentId: string) {
  return {
    agentId,
    agentName: agentId === A ? 'Agente A' : 'Agente B',
    agentStatus: 'active' as const,
    tokenId: 't',
    scopes: ALL_SCOPES,
  };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

export const db = {
  tasks: new Map<string, Row>(),
  approvals: [] as Row[],
  delegations: new Map<string, Row>(),
  runs: new Map<string, Row>(),
  notes: new Map<string, Row>(),
};

let counter = 0;
export function newId(): string {
  counter += 1;
  return `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`;
}

export function reset() {
  db.tasks.clear();
  db.approvals.length = 0;
  db.delegations.clear();
  db.runs.clear();
  db.notes.clear();
}

export function task(over: Row = {}): Row {
  const row = {
    id: newId(),
    title: 'Tarea',
    description: null,
    status: 'todo',
    priority: 'normal',
    autonomy: 'do_with_approval',
    projectId: null,
    project: null,
    parentTaskId: null,
    assigneeType: 'agent',
    assigneeId: A,
    claimedByAgentId: null,
    claimedByAgentName: null,
    leaseExpiresAt: null,
    labels: [],
    subtaskTotal: 0,
    subtaskDone: 0,
    ...over,
  };
  db.tasks.set(row.id, row);
  return row;
}

export const leasedBy = (agentId: string) => ({
  assigneeType: 'agent',
  assigneeId: agentId,
  claimedByAgentId: agentId,
  leaseExpiresAt: new Date(Date.now() + 600_000).toISOString(),
});

export function note(over: Row = {}): Row {
  const row = { id: newId(), title: 'Nota', authorType: 'human', authorId: HUMAN, ...over };
  db.notes.set(row.id, row);
  return row;
}

export function run(agentId: string, over: Row = {}): Row {
  const row = { id: newId(), agentId, taskId: null, delegationId: null, status: 'running', ...over };
  db.runs.set(row.id, row);
  return row;
}

export function delegation(over: Row = {}): Row {
  const row = {
    id: newId(),
    fromType: 'human',
    toAgentId: A,
    taskId: null,
    title: 'Encargo',
    status: 'pending',
    requiresApproval: false,
    approvedAt: null,
    ...over,
  };
  db.delegations.set(row.id, row);
  return row;
}

export function approveAll() {
  for (const approval of db.approvals) {
    if (approval.status === 'pending') approval.status = 'approved';
  }
}

const effective = (approval: Row) => approval.payloadEdited ?? approval.payload;
const same = (a: unknown, b: unknown) => isDeepStrictEqual(a, JSON.parse(JSON.stringify(b)));

// ---------------------------------------------------------------------------
// Module fakes
// ---------------------------------------------------------------------------

export const authAgent = {
  requireAgent: async (request: Request) =>
    actor(request.headers.get('authorization')?.replace('Bearer ', '') ?? A),
  agentActivityActor: (a: Row) => ({ type: 'agent', id: a.agentId, name: a.agentName }),
};

export const activity = { logActivity: async () => {} };

export const comments = {
  addTaskComment: async () => ({ id: newId(), createdAt: new Date().toISOString() }),
  listTaskComments: async () => [],
};

export const tasks = {
  getTask: async (id: string) => (db.tasks.has(id) ? { ...db.tasks.get(id)! } : null),
  getSubtasks: async (id: string) => [...db.tasks.values()].filter((t) => t.parentTaskId === id),
  listTasks: async () => [...db.tasks.values()],
  createTask: async (input: Row) => ({ ...task({ autonomy: 'do_with_approval', ...input }) }),
  updateTask: async (id: string, patch: Row) => {
    const row = db.tasks.get(id);
    if (!row) return null;
    Object.assign(row, patch);
    return { task: { ...row }, recurrenceAdvanced: null };
  },
  deleteTask: async (id: string) => db.tasks.delete(id),
  setTaskLabels: async () => {},
};

export const claims = {
  claimTask: async (taskId: string, agentId: string) => {
    const row = db.tasks.get(taskId);
    if (!row) return { ok: false, reason: 'not_found' };
    Object.assign(row, leasedBy(agentId));
    return { ok: true, task: { ...row }, claimId: 'c', leaseExpiresAt: row.leaseExpiresAt, renewed: false };
  },
  claimNextTask: async () => null,
  renewLease: async () => true,
  releaseLease: async (taskId: string, agentId: string) => {
    const row = db.tasks.get(taskId);
    if (row?.claimedByAgentId === agentId) {
      Object.assign(row, { claimedByAgentId: null, leaseExpiresAt: null });
    }
  },
  releaseExpiredLeases: async () => [],
};

export const approvals = {
  createApproval: async (input: Row) => {
    const payload = JSON.parse(JSON.stringify(input.payload ?? {}));
    const existing = db.approvals.find(
      (a) =>
        a.status === 'pending' &&
        a.agentId === input.agentId &&
        a.taskId === input.taskId &&
        a.tool === input.tool &&
        same(a.payload, payload),
    );
    if (existing) return existing;
    const row = {
      ...input,
      id: newId(),
      payload,
      payloadEdited: null,
      status: 'pending',
      risk: input.risk ?? 'high',
      consumedAt: null,
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
    };
    db.approvals.push(row);
    return row;
  },
  consumeApproval: async (want: Row) => {
    const row = db.approvals.find(
      (a) =>
        a.status === 'approved' &&
        !a.consumedAt &&
        a.agentId === want.agentId &&
        a.taskId === want.taskId &&
        a.tool === want.tool &&
        same(effective(a), want.payload),
    );
    if (!row) return false;
    row.consumedAt = new Date().toISOString();
    return true;
  },
  consumeApprovalById: async (id: string, agentId: string) => {
    const row = db.approvals.find(
      (a) => a.id === id && a.agentId === agentId && a.status === 'approved' && !a.consumedAt,
    );
    if (!row) return null;
    row.consumedAt = new Date().toISOString();
    return row;
  },
  listApprovalsForTask: async (taskId: string) => db.approvals.filter((a) => a.taskId === taskId),
};

export const delegations = {
  getDelegation: async (id: string) => (db.delegations.has(id) ? { ...db.delegations.get(id)! } : null),
  hasActiveDelegation: async (taskId: string, agentId: string) =>
    [...db.delegations.values()].some(
      (d) => d.taskId === taskId && d.toAgentId === agentId && d.approvedAt !== null,
    ),
  listDelegations: async () => [...db.delegations.values()],
  createDelegation: async (input: Row, from: Row) => ({
    ...delegation({ ...input, fromType: from.type }),
  }),
  updateDelegationStatus: async (id: string, input: Row) => {
    const row = db.delegations.get(id);
    if (!row) return null;
    row.status = input.status;
    if (input.approve) row.approvedAt = new Date().toISOString();
    return { ...row };
  },
  getQueue: async () => null,
};

export const runs = {
  getRun: async (id: string) => (db.runs.has(id) ? { ...db.runs.get(id)! } : null),
  getRunDetail: async (id: string) =>
    db.runs.has(id) ? { run: { ...db.runs.get(id)! }, logs: [], artifacts: [] } : null,
  listRuns: async () => [],
  createRun: async (input: Row) => ({ ...run(input.agentId, input) }),
  updateRun: async (id: string, patch: Row) => {
    const row = db.runs.get(id);
    if (!row) return null;
    Object.assign(row, patch);
    return { ...row };
  },
  appendRunLogs: async (id: string, logs: unknown[]) => (db.runs.has(id) ? logs : []),
  createArtifact: async (input: Row) => ({ id: newId(), name: input.name, kind: input.kind }),
};

export const notes = {
  getNote: async (id: string) => (db.notes.has(id) ? { note: db.notes.get(id) } : null),
  deleteNote: async (id: string) => db.notes.delete(id),
};

export const agents = {
  getAgent: async (id: string) =>
    id === A || id === B ? { id, name: 'Agente', status: 'active' } : null,
};

export const session = { getSessionUser: async () => ({ id: HUMAN, name: 'Humano' }) };
