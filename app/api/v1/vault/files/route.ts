import { json, route } from '@/lib/api/http';
import { NOTE_READ_SCOPES } from '@/lib/agent-token';
import { requireAgent } from '@/lib/auth/agent';
import { agentViewer } from '@/lib/domain/note-access';
import { searchFiles } from '@/lib/domain/vault';
import { vaultSearchSchema } from '@/lib/vault/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/v1/vault/files — the vault notes this token may read. */
export async function GET(request: Request) {
  return route(async () => {
    const actor = await requireAgent(request, NOTE_READ_SCOPES);
    const input = vaultSearchSchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    return json(await searchFiles(agentViewer(actor), input));
  });
}
