import { HttpError, json, requireApiUser, requireUuid, route } from '@/lib/api/http';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { listNoteVersions } from '@/lib/domain/notes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** GET /api/notes/:id/versions — history, newest first. */
export async function GET(_request: Request, { params }: Context) {
  return route(async () => {
    await requireApiUser();
    const id = requireUuid((await params).id, 'Nota no encontrada');

    const versions = await listNoteVersions(HUMAN_VIEWER, id);
    if (!versions) throw new HttpError(404, 'Nota no encontrada');

    return json({ versions });
  });
}
