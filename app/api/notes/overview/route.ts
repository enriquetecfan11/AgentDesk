import { json, requireApiUser, route } from '@/lib/api/http';
import { getNoteOverview } from '@/lib/domain/note-overview';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Counts, titles (for `[[links]]`), favourites and sync states, unfiltered. */
export async function GET() {
  return route(async () => {
    const user = await requireApiUser();
    return json(await getNoteOverview(user.id));
  });
}
