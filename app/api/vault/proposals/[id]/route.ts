import { json, parseJson, requireApiUser, requireUuid, route } from '@/lib/api/http';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { decideProposal } from '@/lib/domain/vault';
import { vaultDecisionSchema } from '@/lib/vault/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** PATCH /api/vault/proposals/:id — a person approves or rejects. */
export async function PATCH(request: Request, { params }: Context) {
  return route(async () => {
    const user = await requireApiUser();
    const id = requireUuid((await params).id, 'No existe la propuesta');
    const { decision } = await parseJson(request, vaultDecisionSchema);
    return json(await decideProposal(HUMAN_VIEWER, id, decision, { id: user.id, name: user.name }));
  });
}
