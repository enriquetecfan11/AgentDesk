import { HttpError, json, requireApiUser, requireUuid, route } from '@/lib/api/http';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { setFavorite } from '@/lib/domain/note-favorites';
import { getNote } from '@/lib/domain/notes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

async function toggle(context: Context, favorite: boolean) {
  return route(async () => {
    const user = await requireApiUser();
    const id = requireUuid((await context.params).id, 'Nota no encontrada');
    if (!(await getNote(HUMAN_VIEWER, id))) throw new HttpError(404, 'Nota no encontrada');

    await setFavorite(user.id, id, favorite);
    return json({ favorite });
  });
}

/** PUT /api/notes/:id/favorite */
export async function PUT(_request: Request, context: Context) {
  return toggle(context, true);
}

/** DELETE /api/notes/:id/favorite */
export async function DELETE(_request: Request, context: Context) {
  return toggle(context, false);
}
