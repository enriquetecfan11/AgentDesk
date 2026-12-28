import { HttpError, json, parseJson, requireUuid, route } from '@/lib/api/http';
import { NOTE_READ_SCOPES, NOTE_UPDATE_SCOPES } from '@/lib/agent-token';
import { agentActivityActor, requireAgent } from '@/lib/auth/agent';
import { logActivity } from '@/lib/domain/activity';
import { DuplicateNoteTitleError, getNote, updateNote } from '@/lib/domain/notes';
import { agentViewer } from '@/lib/domain/note-access';
import { noteUpdateSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** GET /api/v1/notes/:id — the note, with its backlinks and outgoing links. */
export async function GET(request: Request, { params }: Context) {
  return route(async () => {
    const actor = await requireAgent(request, NOTE_READ_SCOPES);
    const id = requireUuid((await params).id, 'Nota no encontrada');

    const detail = await getNote(agentViewer(actor), id);
    if (!detail) throw new HttpError(404, 'Nota no encontrada');

    return json(detail);
  });
}

/** PATCH /api/v1/notes/:id */
export async function PATCH(request: Request, { params }: Context) {
  return route(async () => {
    const actor = await requireAgent(request, NOTE_UPDATE_SCOPES);
    const id = requireUuid((await params).id, 'Nota no encontrada');
    const input = await parseJson(request, noteUpdateSchema);

    let detail;
    try {
      detail = await updateNote(agentViewer(actor), id, input);
    } catch (error) {
      if (error instanceof DuplicateNoteTitleError) throw new HttpError(409, error.message);
      throw error;
    }

    if (!detail) throw new HttpError(404, 'Nota no encontrada');

    await logActivity({
      actor: agentActivityActor(actor),
      action: input.title !== undefined ? 'note.renamed' : 'note.updated',
      entityType: 'note',
      entityId: id,
      meta: { title: detail.note.title, fields: Object.keys(input), via: 'api' },
    });

    return json(detail);
  });
}
