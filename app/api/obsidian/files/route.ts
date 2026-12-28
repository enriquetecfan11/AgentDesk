import { json, requireApiUser, requireUuid, route } from '@/lib/api/http';
import { listUnlinkedFiles } from '@/lib/domain/obsidian';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/obsidian/files?vault=&q=&noteId= — unlinked files of a vault. */
export async function GET(request: Request) {
  return route(async () => {
    await requireApiUser();
    const params = new URL(request.url).searchParams;
    const noteId = params.get('noteId');
    const files = await listUnlinkedFiles(
      params.get('vault') === 'discarded' ? 'discarded' : 'main',
      (params.get('q') ?? '').slice(0, 200),
      noteId ? requireUuid(noteId, 'Nota no encontrada') : null,
    );
    return json({ files });
  });
}
