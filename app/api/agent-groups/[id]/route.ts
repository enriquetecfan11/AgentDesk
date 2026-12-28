import { HttpError, json, parseJson, requireApiUser, requireUuid, route } from '@/lib/api/http';
import { logActivity } from '@/lib/domain/activity';
import { deleteAgentGroup, updateAgentGroup } from '@/lib/domain/agent-groups';
import { agentGroupUpdateSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** PATCH /api/agent-groups/:id — rename or reorder. */
export async function PATCH(request: Request, { params }: Context) {
  return route(async () => {
    const user = await requireApiUser();
    const id = requireUuid((await params).id, 'Grupo no encontrado');
    const input = await parseJson(request, agentGroupUpdateSchema);

    const group = await updateAgentGroup(id, input);
    if (!group) throw new HttpError(404, 'Grupo no encontrado');

    await logActivity({
      actor: { type: 'human', id: user.id, name: user.name },
      action: 'agent_group.updated',
      entityType: 'agent_group',
      entityId: id,
      meta: { fields: Object.keys(input), name: group.name },
    });

    return json({ group });
  });
}

/** DELETE /api/agent-groups/:id — the agents stay, ungrouped. */
export async function DELETE(_request: Request, { params }: Context) {
  return route(async () => {
    const user = await requireApiUser();
    const id = requireUuid((await params).id, 'Grupo no encontrado');

    const group = await deleteAgentGroup(id);
    if (!group) throw new HttpError(404, 'Grupo no encontrado');

    await logActivity({
      actor: { type: 'human', id: user.id, name: user.name },
      action: 'agent_group.deleted',
      entityType: 'agent_group',
      entityId: id,
      meta: { name: group.name },
    });

    return json({ ok: true });
  });
}
