import { json, requireApiUser, requireUuid, route } from '@/lib/api/http';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { listVersions } from '@/lib/domain/vault';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** GET /api/vault/files/:id/versions — also for a deleted file. */
export async function GET(_request: Request, { params }: Context) {
  return route(async () => {
    await requireApiUser();
    const id = requireUuid((await params).id, 'No existe el archivo');
    return json({ versions: await listVersions(HUMAN_VIEWER, id) });
  });
}
