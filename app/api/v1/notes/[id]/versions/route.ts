import { HttpError, json, requireUuid, route } from '@/lib/api/http';
import { requireAgent } from '@/lib/auth/agent';
import { agentViewer } from '@/lib/domain/note-access';
import { listNoteVersions } from '@/lib/domain/notes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** GET /api/v1/notes/:id/versions — needs `notes:history` and read access. */
export async function GET(request: Request, { params }: Context) {
  return route(async () => {
    const actor = await requireAgent(request, 'notes:history');
    const id = requireUuid((await params).id, 'Nota no encontrada');

    const versions = await listNoteVersions(agentViewer(actor), id);
    if (!versions) throw new HttpError(404, 'Nota no encontrada');

    return json({ versions });
  });
}
