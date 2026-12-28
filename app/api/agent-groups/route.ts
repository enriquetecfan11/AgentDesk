import { json, parseJson, requireApiUser, route } from '@/lib/api/http';
import { logActivity } from '@/lib/domain/activity';
import { createAgentGroup, listAgentGroups } from '@/lib/domain/agent-groups';
import { agentGroupCreateSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/agent-groups */
export async function GET() {
  return route(async () => {
    await requireApiUser();
    return json({ groups: await listAgentGroups() });
  });
}

/** POST /api/agent-groups */
export async function POST(request: Request) {
  return route(async () => {
    const user = await requireApiUser();
    const input = await parseJson(request, agentGroupCreateSchema);

    const group = await createAgentGroup(input);

    await logActivity({
      actor: { type: 'human', id: user.id, name: user.name },
      action: 'agent_group.created',
      entityType: 'agent_group',
      entityId: group.id,
      meta: { name: group.name },
    });

    return json({ group }, { status: 201 });
  });
}
