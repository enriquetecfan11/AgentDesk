import { json, parseJson, requireApiUser, requireUuid, route } from '@/lib/api/http';
import { deleteRule, moveRule } from '@/lib/domain/obsidian';
import { ruleMoveSchema } from '@/lib/obsidian/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** PATCH /api/obsidian/rules/:id — changes its priority. */
export async function PATCH(request: Request, { params }: Context) {
  return route(async () => {
    await requireApiUser();
    const id = requireUuid((await params).id, 'La regla no existe');
    await moveRule(id, (await parseJson(request, ruleMoveSchema)).direction);
    return json({ ok: true });
  });
}

/** DELETE /api/obsidian/rules/:id */
export async function DELETE(_request: Request, { params }: Context) {
  return route(async () => {
    await requireApiUser();
    await deleteRule(requireUuid((await params).id, 'La regla no existe'));
    return json({ ok: true });
  });
}
