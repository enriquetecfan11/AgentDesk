import { json, requireUuid, route } from '@/lib/api/http';
import { NOTE_READ_SCOPES } from '@/lib/agent-token';
import { requireAgent } from '@/lib/auth/agent';
import { agentViewer } from '@/lib/domain/note-access';
import { getFile } from '@/lib/domain/vault';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** GET /api/v1/vault/files/:id — 404 when missing or not readable. */
export async function GET(request: Request, { params }: Context) {
  return route(async () => {
    const actor = await requireAgent(request, NOTE_READ_SCOPES);
    const id = requireUuid((await params).id, 'No existe el archivo');
    return json(await getFile(agentViewer(actor), id));
  });
}
