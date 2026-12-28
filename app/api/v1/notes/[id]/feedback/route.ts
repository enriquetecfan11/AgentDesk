import { HttpError, json, requireUuid, route } from '@/lib/api/http';
import { NOTE_READ_SCOPES } from '@/lib/agent-token';
import { requireAgent } from '@/lib/auth/agent';
import { agentViewer } from '@/lib/domain/note-access';
import { getNoteFeedback } from '@/lib/domain/notes';
import { notePageQuerySchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** GET /api/v1/notes/:id/feedback — status and review comments. */
export async function GET(request: Request, { params }: Context) {
  return route(async () => {
    const actor = await requireAgent(request, NOTE_READ_SCOPES);
    const id = requireUuid((await params).id, 'Nota no encontrada');
    const page = notePageQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));

    const feedback = await getNoteFeedback(agentViewer(actor), id, page);
    if (!feedback) throw new HttpError(404, 'Nota no encontrada');

    return json(feedback);
  });
}
