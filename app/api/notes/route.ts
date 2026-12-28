import { HttpError, json, parseJson, requireApiUser, route } from '@/lib/api/http';
import { noteFiltersFromUrl } from '@/lib/api/query';
import { logActivity } from '@/lib/domain/activity';
import { recentSince } from '@/lib/domain/note-overview';
import { createNote, DuplicateNoteTitleError, listNotesPage, NOTE_SORTS } from '@/lib/domain/notes';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { noteCreateSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/notes
 *
 * Filters: `q`, `projectId`, `authorType`, `authorId`, `limit`, `offset`.
 * Screen-only options: `sort`, `favorite=1`, `recent=1`.
 * The response includes `total` and `nextOffset` alongside the page.
 */
export async function GET(request: Request) {
  return route(async () => {
    const user = await requireApiUser();

    const { filters, limit, offset } = noteFiltersFromUrl(request.url);
    // Options of the app's own screens: the agent API does not take them.
    const params = new URL(request.url).searchParams;
    const sort = NOTE_SORTS.find((candidate) => candidate === params.get('sort'));
    return json(
      await listNotesPage(
        HUMAN_VIEWER,
        {
          ...filters,
          sort,
          favoriteOf: params.get('favorite') === '1' ? user.id : undefined,
          updatedSince: params.get('recent') === '1' ? recentSince() : undefined,
        },
        limit,
        offset,
      ),
    );
  });
}

/** POST /api/notes */
export async function POST(request: Request) {
  return route(async () => {
    const user = await requireApiUser();
    const input = await parseJson(request, noteCreateSchema);

    let detail;
    try {
      detail = await createNote(HUMAN_VIEWER, input, { type: 'human', id: user.id, name: user.name });
    } catch (error) {
      if (error instanceof DuplicateNoteTitleError) throw new HttpError(409, error.message);
      throw error;
    }

    await logActivity({
      actor: { type: 'human', id: user.id, name: user.name },
      action: 'note.created',
      entityType: 'note',
      entityId: detail.note.id,
      meta: { title: detail.note.title },
    });

    return json(detail, { status: 201 });
  });
}
