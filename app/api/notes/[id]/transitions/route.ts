import { HttpError, json, parseJson, requireApiUser, requireUuid, route } from '@/lib/api/http';
import { mapNoteError } from '@/lib/api/note-errors';
import { logActivity } from '@/lib/domain/activity';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { transitionNote } from '@/lib/domain/notes';
import { noteTransitionSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** POST /api/notes/:id/transitions — a person's review decisions. */
export async function POST(request: Request, { params }: Context) {
  return route(async () => {
    const user = await requireApiUser();
    const id = requireUuid((await params).id, 'Nota no encontrada');
    const input = await parseJson(request, noteTransitionSchema);

    let detail;
    try {
      detail = await transitionNote(HUMAN_VIEWER, id, input, { id: user.id, name: user.name });
    } catch (error) {
      mapNoteError(error);
    }
    if (!detail) throw new HttpError(404, 'Nota no encontrada');

    await logActivity({
      actor: { type: 'human', id: user.id, name: user.name },
      action: `note.${input.action}`,
      entityType: 'note',
      entityId: id,
      meta: { title: detail.note.title, status: detail.note.status, version: detail.note.version },
    });

    return json(detail);
  });
}
