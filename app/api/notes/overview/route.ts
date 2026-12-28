import { json, requireApiUser, route } from '@/lib/api/http';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { countByStatus, listNoteTitles } from '@/lib/domain/notes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Counts per state and every title (for `[[links]]`), whatever is filtered. */
export async function GET() {
  return route(async () => {
    await requireApiUser();
    const [counts, titles] = await Promise.all([
      countByStatus(HUMAN_VIEWER),
      listNoteTitles(HUMAN_VIEWER),
    ]);
    return json({ counts, titles });
  });
}
