import { HttpError, json, parseJson, requireUuid, route } from '@/lib/api/http';
import { mapNoteError } from '@/lib/api/note-errors';
import { agentActivityActor, requireAgent } from '@/lib/auth/agent';
import { logActivity } from '@/lib/domain/activity';
import { agentViewer } from '@/lib/domain/note-access';
import { transitionNote } from '@/lib/domain/notes';
import { noteSubmitSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** POST /api/v1/notes/:id/submit — the only transition an agent has. */
export async function POST(request: Request, { params }: Context) {
  return route(async () => {
    const actor = await requireAgent(request, 'notes:submit');
    const id = requireUuid((await params).id, 'Nota no encontrada');
    const { expectedRevision } = await parseJson(request, noteSubmitSchema);

    let detail;
    try {
      detail = await transitionNote(agentViewer(actor), id, {
        action: 'submit',
        expectedRevision,
      });
    } catch (error) {
      mapNoteError(error);
    }
    if (!detail) throw new HttpError(404, 'Nota no encontrada');

    await logActivity({
      actor: agentActivityActor(actor),
      action: 'note.submit',
      entityType: 'note',
      entityId: id,
      meta: { title: detail.note.title, version: detail.note.version, via: 'api' },
    });

    return json(detail);
  });
}
