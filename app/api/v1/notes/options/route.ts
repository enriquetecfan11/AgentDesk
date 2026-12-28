import { json, route } from '@/lib/api/http';
import { NOTE_READ_SCOPES } from '@/lib/agent-token';
import { requireAgent } from '@/lib/auth/agent';
import { agentViewer } from '@/lib/domain/note-access';
import { listOrganization } from '@/lib/domain/note-organization';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/v1/notes/options — folders, categories, tags and templates. */
export async function GET(request: Request) {
  return route(async () => {
    const actor = await requireAgent(request, [...NOTE_READ_SCOPES, 'notes:create']);
    return json(await listOrganization(agentViewer(actor)));
  });
}
