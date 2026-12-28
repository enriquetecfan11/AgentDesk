import { HttpError, json, parseJson, requireApiUser, requireUuid, route } from '@/lib/api/http';
import { mapNoteError } from '@/lib/api/note-errors';
import { logActivity } from '@/lib/domain/activity';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { getNoteAccess, setNoteAccess } from '@/lib/domain/notes';
import { noteAccessSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** GET /api/notes/:id/access — visibility and ACL. */
export async function GET(_request: Request, { params }: Context) {
  return route(async () => {
    await requireApiUser();
    const id = requireUuid((await params).id, 'Nota no encontrada');

    const access = await getNoteAccess(HUMAN_VIEWER, id);
    if (!access) throw new HttpError(404, 'Nota no encontrada');

    return json(access);
  });
}

/** PUT /api/notes/:id/access — replaces both. Session only: agents cannot reach it. */
export async function PUT(request: Request, { params }: Context) {
  return route(async () => {
    const user = await requireApiUser();
    const id = requireUuid((await params).id, 'Nota no encontrada');
    const input = await parseJson(request, noteAccessSchema);

    let access;
    try {
      access = await setNoteAccess(HUMAN_VIEWER, id, input);
    } catch (error) {
      mapNoteError(error);
    }
    if (!access) throw new HttpError(404, 'Nota no encontrada');

    await logActivity({
      actor: { type: 'human', id: user.id, name: user.name },
      action: 'note.access_changed',
      entityType: 'note',
      entityId: id,
      meta: { visibility: access.visibility, shares: access.shares },
    });

    return json(access);
  });
}
