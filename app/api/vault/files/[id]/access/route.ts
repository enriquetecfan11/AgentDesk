import { json, parseJson, requireApiUser, requireUuid, route } from '@/lib/api/http';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { setAccess } from '@/lib/domain/vault';
import { vaultAccessSchema } from '@/lib/vault/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** PUT /api/vault/files/:id/access */
export async function PUT(request: Request, { params }: Context) {
  return route(async () => {
    const user = await requireApiUser();
    const id = requireUuid((await params).id, 'No existe el archivo');
    const input = await parseJson(request, vaultAccessSchema);
    await setAccess(HUMAN_VIEWER, id, input, { type: 'human', id: user.id, name: user.name });
    return json({ ok: true });
  });
}
