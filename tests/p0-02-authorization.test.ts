/** P0-02: REST v1 and MCP must offer the same guarantees. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { A, B, actor, approveAll, db, leasedBy, note, reset, run, task } from './fake-domain';

vi.mock('@/lib/auth/agent', async () => (await import('./fake-domain')).authAgent);
vi.mock('@/lib/domain/activity', async () => (await import('./fake-domain')).activity);
vi.mock('@/lib/domain/comments', async () => (await import('./fake-domain')).comments);
vi.mock('@/lib/domain/tasks', async () => (await import('./fake-domain')).tasks);
vi.mock('@/lib/domain/claims', async () => (await import('./fake-domain')).claims);
vi.mock('@/lib/domain/approvals', async () => (await import('./fake-domain')).approvals);
vi.mock('@/lib/domain/delegations', async () => (await import('./fake-domain')).delegations);
vi.mock('@/lib/domain/runs', async () => (await import('./fake-domain')).runs);
vi.mock('@/lib/domain/notes', async (original) => ({
  ...(await original<object>()),
  ...(await import('./fake-domain')).notes,
}));

import { DELETE as deleteNoteRoute } from '@/app/api/v1/notes/[id]/route';
import { DELETE, PATCH } from '@/app/api/v1/tasks/[id]/route';
import { POST } from '@/app/api/v1/tasks/route';
import { callTool } from '@/lib/mcp';

function request(method: string, body?: unknown, agent = A) {
  return new Request('http://app/x', {
    method,
    headers: { authorization: `Bearer ${agent}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const at = (id: string) => ({ params: Promise.resolve({ id }) });

async function mcp(name: string, args: Record<string, unknown>, agent = A) {
  const result = await callTool(actor(agent), name, args);
  const text = (result.content[0] as { text: string }).text;
  return { isError: Boolean(result.isError), text };
}

beforeEach(reset);

describe('autonomy', () => {
  it('REST parks a change on a suggest_only task', async () => {
    const t = task({ autonomy: 'suggest_only' });
    const response = await PATCH(request('PATCH', { status: 'done' }), at(t.id));
    expect(response.status).toBe(202);
    expect(db.tasks.get(t.id)!.status).toBe('todo');
  });

  it('REST refuses to let an agent change its autonomy', async () => {
    const t = task();
    const response = await PATCH(request('PATCH', { autonomy: 'autonomous_low_risk' }), at(t.id));
    expect(response.status).toBe(403);
    expect(db.tasks.get(t.id)!.autonomy).toBe('do_with_approval');
  });

  it('REST accepts the current autonomy sent back unchanged', async () => {
    const t = task();
    const body = { autonomy: 'do_with_approval', title: 'Otro' };
    expect((await PATCH(request('PATCH', body), at(t.id))).status).toBe(200);
  });

  it('MCP refuses to let an agent change its autonomy', async () => {
    const t = task();
    const result = await mcp('update_task', { taskId: t.id, autonomy: 'autonomous_low_risk' });
    expect(result.isError).toBe(true);
    expect(db.tasks.get(t.id)!.autonomy).toBe('do_with_approval');
  });

  it('refuses a new task with more autonomy than the default or its parent', async () => {
    const root = await POST(request('POST', { title: 'x', autonomy: 'autonomous_low_risk' }));
    expect(root.status).toBe(403);
    const parent = task({ autonomy: 'suggest_only' });
    const child = await mcp('create_task', {
      title: 'x',
      parentTaskId: parent.id,
      autonomy: 'do_with_approval',
    });
    expect(child.isError).toBe(true);
    expect(db.tasks.size).toBe(1);
  });

  it('REST parks a subtask of a suggest_only task', async () => {
    const parent = task({ autonomy: 'suggest_only' });
    const response = await POST(request('POST', { title: 'x', parentTaskId: parent.id }));
    expect(response.status).toBe(202);
    expect(db.tasks.size).toBe(1);
  });
});

describe('ownership and leases', () => {
  it('REST: cannot modify or delete a task another agent holds', async () => {
    const t = task(leasedBy(B));
    expect((await PATCH(request('PATCH', { status: 'cancelled' }), at(t.id))).status).toBe(403);
    expect((await DELETE(request('DELETE'), at(t.id))).status).toBe(403);
    expect(db.tasks.get(t.id)!.status).toBe('todo');
  });

  it('MCP: cannot modify a task another agent holds', async () => {
    const t = task(leasedBy(B));
    expect((await mcp('update_task', { taskId: t.id, title: 'mío' })).isError).toBe(true);
    expect((await mcp('create_subtask', { parentTaskId: t.id, title: 'x' })).isError).toBe(true);
    expect(db.tasks.get(t.id)!.title).toBe('Tarea');
  });

  it('cannot modify a task assigned to the human', async () => {
    const t = task({ assigneeType: 'human', assigneeId: null });
    expect((await PATCH(request('PATCH', { status: 'done' }), at(t.id))).status).toBe(403);
  });

  it('cannot claim a task that is not its own', async () => {
    const t = task({ assigneeType: 'agent', assigneeId: B });
    expect((await mcp('claim_task', { taskId: t.id })).isError).toBe(true);
    expect(db.tasks.get(t.id)!.claimedByAgentId).toBeNull();
  });

  it('cannot hand work to another agent by creating or reassigning', async () => {
    const created = await POST(
      request('POST', { title: 'x', assigneeType: 'agent', assigneeId: B }),
    );
    expect(created.status).toBe(403);
    const t = task();
    const moved = await PATCH(request('PATCH', { assigneeId: B }), at(t.id));
    expect(moved.status).toBe(403);
    expect(db.tasks.get(t.id)!.assigneeId).toBe(A);
  });

  it('MCP: cannot write to, close or attach to another agent run', async () => {
    const other = run(B);
    expect((await mcp('log_run', { runId: other.id, message: 'x' })).isError).toBe(true);
    expect((await mcp('append_log', { runId: other.id, message: 'x' })).isError).toBe(true);
    expect((await mcp('finish_run', { runId: other.id, status: 'failed' })).isError).toBe(true);
    for (const tool of ['add_artifact', 'attach_artifact']) {
      expect((await mcp(tool, { runId: other.id, name: 'a', content: 'x' })).isError).toBe(true);
    }
    expect(db.runs.get(other.id)!.status).toBe('running');
  });
});

describe('destructive operations', () => {
  it('REST: deleting a task needs approval, which works exactly once', async () => {
    const t = task();
    expect((await DELETE(request('DELETE'), at(t.id))).status).toBe(202);
    expect(db.tasks.has(t.id)).toBe(true);
    approveAll();
    expect((await DELETE(request('DELETE'), at(t.id))).status).toBe(200);
    expect(db.tasks.has(t.id)).toBe(false);
    expect(db.approvals.filter((a) => a.consumedAt)).toHaveLength(1);
  });

  it('an agent cannot delete a human note', async () => {
    const n = note();
    expect((await deleteNoteRoute(request('DELETE'), at(n.id))).status).toBe(403);
    expect((await mcp('delete_note', { noteId: n.id })).isError).toBe(true);
    expect(db.notes.has(n.id)).toBe(true);
  });

  it('but can delete its own', async () => {
    const n = note({ authorType: 'agent', authorId: A });
    expect((await deleteNoteRoute(request('DELETE'), at(n.id))).status).toBe(204);
  });
});

describe('single-use approvals', () => {
  it('MCP: an approved action runs once, then asks again', async () => {
    const t = task({ autonomy: 'suggest_only', ...leasedBy(A) });
    const args = { taskId: t.id, status: 'review' };
    expect((await mcp('update_task_status', args)).text).toContain('pending_approval');
    approveAll();
    expect((await mcp('update_task_status', args)).text).not.toContain('pending_approval');
    expect(db.tasks.get(t.id)!.status).toBe('review');
    expect((await mcp('update_task_status', args)).text).toContain('pending_approval');
  });

  it('REST: an approval does not cover different arguments', async () => {
    const t = task({ autonomy: 'suggest_only' });
    await PATCH(request('PATCH', { status: 'review' }), at(t.id));
    approveAll();
    expect((await PATCH(request('PATCH', { status: 'done' }), at(t.id))).status).toBe(202);
    expect((await PATCH(request('PATCH', { status: 'review' }), at(t.id))).status).toBe(200);
  });

  it('honours the arguments the person edited', async () => {
    const t = task({ autonomy: 'suggest_only' });
    await PATCH(request('PATCH', { title: 'del agente' }), at(t.id));
    db.approvals[0].payloadEdited = { taskId: t.id, title: 'editado' };
    approveAll();
    expect((await PATCH(request('PATCH', { title: 'del agente' }), at(t.id))).status).toBe(202);
    expect((await PATCH(request('PATCH', { title: 'editado' }), at(t.id))).status).toBe(200);
  });

  it('request_approval cannot mint a permission for an internal operation', async () => {
    const t = task();
    const result = await mcp('request_approval', {
      taskId: t.id,
      tool: 'delete_task',
      title: 'Limpiar caché',
      payload: { taskId: t.id },
    });
    expect(result.isError).toBe(true);
    expect(db.approvals).toHaveLength(0);
  });

  it('an external approval can be consumed only once', async () => {
    const t = task();
    await mcp('request_approval', { taskId: t.id, tool: 'shell.run', title: 'ls' });
    const approvalId = db.approvals[0].id;
    expect((await mcp('consume_approval', { approvalId })).isError).toBe(true);
    approveAll();
    expect((await mcp('consume_approval', { approvalId }, B)).isError).toBe(true);
    expect((await mcp('consume_approval', { approvalId })).isError).toBe(false);
    expect((await mcp('consume_approval', { approvalId })).isError).toBe(true);
  });
});
