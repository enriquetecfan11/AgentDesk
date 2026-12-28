import { HttpError, json, requireUuid, route } from '@/lib/api/http';
import { requireAgent } from '@/lib/auth/agent';
import { agentViewer } from '@/lib/domain/note-access';
import { getNoteHistory } from '@/lib/domain/notes';
import { notePageQuerySchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/**
 * GET /api/v1/notes/:id/versions — needs `notes:history` and read access.
 * Pages without bodies; `?version=n` returns that one with its body.
 */
export async function GET(request: Request, { params }: Context) {
  return route(async () => {
    const actor = await requireAgent(request, 'notes:history');
    const id = requireUuid((await params).id, 'Nota no encontrada');

    const query = notePageQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));

    const history = await getNoteHistory(agentViewer(actor), id, query);
    if (!history) throw new HttpError(404, 'Nota no encontrada');

    return json(history);
  });
}
