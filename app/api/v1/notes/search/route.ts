import { json, route } from '@/lib/api/http';
import { NOTE_READ_SCOPES } from '@/lib/agent-token';
import { requireAgent } from '@/lib/auth/agent';
import { agentViewer } from '@/lib/domain/note-access';
import { listNotesPage } from '@/lib/domain/notes';
import { noteSearchQuerySchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/v1/notes/search?q=… — full text, ranked, excerpts only. */
export async function GET(request: Request) {
  return route(async () => {
    const actor = await requireAgent(request, NOTE_READ_SCOPES);
    const { q, limit, offset, ...filters } = noteSearchQuerySchema.parse(
      Object.fromEntries(new URL(request.url).searchParams),
    );

    return json(
      await listNotesPage(agentViewer(actor), { ...filters, search: q }, limit, offset),
    );
  });
}
