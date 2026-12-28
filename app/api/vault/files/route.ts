import { json, requireApiUser, route } from '@/lib/api/http';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { searchFiles } from '@/lib/domain/vault';
import { vaultSearchSchema } from '@/lib/vault/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/vault/files?q=&vault=&tag=&limit=&offset= — full text search. */
export async function GET(request: Request) {
  return route(async () => {
    await requireApiUser();
    const input = vaultSearchSchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    return json(await searchFiles(HUMAN_VIEWER, input));
  });
}
