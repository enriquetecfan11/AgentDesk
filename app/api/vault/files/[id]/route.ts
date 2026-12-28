import { json, requireApiUser, requireUuid, route } from '@/lib/api/http';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { getFile } from '@/lib/domain/vault';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** GET /api/vault/files/:id — content, links, backlinks and access. */
export async function GET(_request: Request, { params }: Context) {
  return route(async () => {
    await requireApiUser();
    const id = requireUuid((await params).id, 'No existe el archivo');
    return json(await getFile(HUMAN_VIEWER, id));
  });
}
