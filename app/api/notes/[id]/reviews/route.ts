import { HttpError, json, parseJson, requireApiUser, requireUuid, route } from '@/lib/api/http';
import { logActivity } from '@/lib/domain/activity';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { addReviewComment } from '@/lib/domain/notes';
import { noteCommentSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** POST /api/notes/:id/reviews — a review comment for the agent. */
export async function POST(request: Request, { params }: Context) {
  return route(async () => {
    const user = await requireApiUser();
    const id = requireUuid((await params).id, 'Nota no encontrada');
    const { body } = await parseJson(request, noteCommentSchema);

    const detail = await addReviewComment(HUMAN_VIEWER, id, body, { id: user.id, name: user.name });
    if (!detail) throw new HttpError(404, 'Nota no encontrada');

    await logActivity({
      actor: { type: 'human', id: user.id, name: user.name },
      action: 'note.commented',
      entityType: 'note',
      entityId: id,
      meta: { title: detail.note.title },
    });

    return json(detail, { status: 201 });
  });
}
