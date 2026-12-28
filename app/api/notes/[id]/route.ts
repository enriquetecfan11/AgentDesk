import { HttpError, json, parseJson, requireApiUser, requireUuid, route } from '@/lib/api/http';
import { logActivity } from '@/lib/domain/activity';
import {
  deleteNote,
  getNote,
  updateNote,
} from '@/lib/domain/notes';
import { mapNoteError } from '@/lib/api/note-errors';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { noteUpdateSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** GET /api/notes/:id — note, backlinks and outgoing links. */
export async function GET(_request: Request, { params }: Context) {
  return route(async () => {
    await requireApiUser();
    const id = requireUuid((await params).id, 'Nota no encontrada');

    const detail = await getNote(HUMAN_VIEWER, id);
    if (!detail) throw new HttpError(404, 'Nota no encontrada');

    return json(detail);
  });
}

/** PATCH /api/notes/:id */
export async function PATCH(request: Request, { params }: Context) {
  return route(async () => {
    const user = await requireApiUser();
    const id = requireUuid((await params).id, 'Nota no encontrada');
    const input = await parseJson(request, noteUpdateSchema);

    let detail;
    try {
      detail = await updateNote(HUMAN_VIEWER, id, input, {
        type: 'human',
        id: user.id,
        name: user.name,
      });
    } catch (error) {
      mapNoteError(error);
    }

    if (!detail) throw new HttpError(404, 'Nota no encontrada');

    await logActivity({
      actor: { type: 'human', id: user.id, name: user.name },
      action: input.title !== undefined ? 'note.renamed' : 'note.updated',
      entityType: 'note',
      entityId: detail.note.id,
      meta: { title: detail.note.title, fields: Object.keys(input) },
    });

    return json(detail);
  });
}

/** DELETE /api/notes/:id */
export async function DELETE(request: Request, { params }: Context) {
  return route(async () => {
    const user = await requireApiUser();
    const id = requireUuid((await params).id, 'Nota no encontrada');

    const detail = await getNote(HUMAN_VIEWER, id);
    if (!detail) throw new HttpError(404, 'Nota no encontrada');

    const revision = Number(new URL(request.url).searchParams.get('expectedRevision'));
    if (!Number.isInteger(revision) || revision < 1) {
      throw new HttpError(422, 'Falta el parámetro expectedRevision');
    }
    try {
      await deleteNote(HUMAN_VIEWER, id, revision);
    } catch (error) {
      mapNoteError(error);
    }

    await logActivity({
      actor: { type: 'human', id: user.id, name: user.name },
      action: 'note.deleted',
      entityType: 'note',
      entityId: id,
      meta: { title: detail.note.title },
    });

    return new Response(null, { status: 204 });
  });
}
