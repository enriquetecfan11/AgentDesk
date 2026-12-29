/** P0-03: no agent gives or does delegated work without a person's say-so. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { A, B, actor, db, delegation, leasedBy, reset, run, task } from './fake-domain';

vi.mock('@/lib/auth/agent', async () => (await import('./fake-domain')).authAgent);
vi.mock('@/lib/auth/session', async () => (await import('./fake-domain')).session);
vi.mock('@/lib/domain/mcp-requests', () => ({ recordMcpRequest: vi.fn() }));
vi.mock('@/lib/domain/activity', async () => (await import('./fake-domain')).activity);
vi.mock('@/lib/domain/agents', async () => (await import('./fake-domain')).agents);
vi.mock('@/lib/domain/comments', async () => (await import('./fake-domain')).comments);
vi.mock('@/lib/domain/tasks', async () => (await import('./fake-domain')).tasks);
vi.mock('@/lib/domain/claims', async () => (await import('./fake-domain')).claims);
vi.mock('@/lib/domain/approvals', async () => (await import('./fake-domain')).approvals);
vi.mock('@/lib/domain/delegations', async () => (await import('./fake-domain')).delegations);
vi.mock('@/lib/domain/runs', async () => (await import('./fake-domain')).runs);

import { PATCH as humanPatch } from '@/app/api/delegations/[id]/route';
import { PATCH } from '@/app/api/v1/delegations/[id]/route';
import { POST } from '@/app/api/v1/delegations/route';
import { PATCH as patchRun } from '@/app/api/v1/runs/[id]/route';
import { POST as postRun } from '@/app/api/v1/runs/route';
import { callTool } from '@/lib/mcp';

function request(method: string, body: unknown, agent = A) {
  return new Request('http://app/x', {
    method,
    headers: { authorization: `Bearer ${agent}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}
const at = (id: string) => ({ params: Promise.resolve({ id }) });
const mcp = async (name: string, args: Record<string, unknown>, agent = A) =>
  Boolean((await callTool(actor(agent), name, args)).isError);

beforeEach(reset);

describe('creating a delegation', () => {
  it('REST parks it for approval and creates nothing', async () => {
    const t = task(leasedBy(A));
    const response = await POST(request('POST', { toAgentId: B, title: 'x', taskId: t.id }));
    expect(response.status).toBe(202);
    expect(db.delegations.size).toBe(0);
    expect(db.approvals).toMatchObject([{ tool: 'propose_delegation', status: 'pending' }]);
  });

  it('REST requires a task, so there is something to approve against', async () => {
    const response = await POST(request('POST', { toAgentId: B, title: 'x' }));
    expect(response.status).toBe(422);
    expect(db.delegations.size).toBe(0);
  });

  it('neither door may delegate another agent task', async () => {
    const t = task(leasedBy(B));
    const body = { toAgentId: B, title: 'x', taskId: t.id };
    expect((await POST(request('POST', body))).status).toBe(403);
    expect(await mcp('propose_delegation', body)).toBe(true);
    expect(db.approvals).toHaveLength(0);
  });
});

describe('an unapproved delegation', () => {
  const unapproved = () => delegation({ requiresApproval: true });

  it('REST cannot move it forward', async () => {
    const d = unapproved();
    for (const status of ['accepted', 'in_progress', 'completed']) {
      expect((await PATCH(request('PATCH', { status }), at(d.id))).status).not.toBe(200);
    }
    expect(db.delegations.get(d.id)!.status).toBe('pending');
  });

  it('MCP cannot move it forward', async () => {
    const d = unapproved();
    expect(await mcp('update_delegation', { delegationId: d.id, status: 'completed' })).toBe(true);
    expect(db.delegations.get(d.id)!.status).toBe('pending');
  });

  it('a run cannot be opened on it, by either door', async () => {
    const d = unapproved();
    const response = await postRun(request('POST', { delegationId: d.id, status: 'running' }));
    expect(response.status).toBe(403);
    expect(await mcp('start_run', { delegationId: d.id })).toBe(true);
    expect(db.runs.size).toBe(0);
  });

  it('can still be turned down', async () => {
    const d = unapproved();
    expect((await PATCH(request('PATCH', { status: 'rejected' }), at(d.id))).status).toBe(200);
  });

  it('runs once the human approves it', async () => {
    const d = unapproved();
    await humanPatch(request('PATCH', { action: 'approve' }), at(d.id));
    expect((await PATCH(request('PATCH', { status: 'accepted' }), at(d.id))).status).toBe(200);
  });

  it('an old agent-created one counts as unapproved', async () => {
    const d = delegation({ fromType: 'agent' });
    expect((await PATCH(request('PATCH', { status: 'accepted' }), at(d.id))).status).toBe(403);
  });
});

describe('state machine', () => {
  it('walks the legitimate path, repeats included', async () => {
    const d = delegation();
    for (const status of ['accepted', 'in_progress', 'in_progress', 'failed', 'in_progress', 'completed']) {
      expect((await PATCH(request('PATCH', { status }), at(d.id))).status, status).toBe(200);
    }
  });

  it('refuses to skip or to reopen', async () => {
    const skip = delegation();
    expect((await PATCH(request('PATCH', { status: 'completed' }), at(skip.id))).status).toBe(409);
    for (const status of ['completed', 'cancelled', 'rejected']) {
      const d = delegation({ status });
      expect((await PATCH(request('PATCH', { status: 'in_progress' }), at(d.id))).status).toBe(409);
      expect((await humanPatch(request('PATCH', { action: 'approve' }), at(d.id))).status).toBe(409);
    }
  });

  it('a finished run cannot be reopened', async () => {
    const r = run(A, { status: 'succeeded' });
    expect((await patchRun(request('PATCH', { status: 'running' }), at(r.id))).status).toBe(409);
    expect(await mcp('finish_run', { runId: r.id, status: 'failed' })).toBe(true);
    expect(db.runs.get(r.id)!.status).toBe('succeeded');
  });
});
