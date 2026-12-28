import { json, parseJson, requireApiUser, route } from '@/lib/api/http';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { requestOperation } from '@/lib/domain/vault';
import { vaultOperationSchema } from '@/lib/vault/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/vault/operations — create, write, mkdir, move or delete (queued). */
export async function POST(request: Request) {
  return route(async () => {
    const user = await requireApiUser();
    const input = await parseJson(request, vaultOperationSchema);
    const jobId = await requestOperation(HUMAN_VIEWER, input, { id: user.id, name: user.name });
    return json({ jobId }, { status: 202 });
  });
}
