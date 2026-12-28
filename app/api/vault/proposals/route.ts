import { json, requireApiUser, route } from '@/lib/api/http';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { listProposals } from '@/lib/domain/vault';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/vault/proposals — what agents want to write. */
export async function GET() {
  return route(async () => {
    await requireApiUser();
    return json({ proposals: await listProposals(HUMAN_VIEWER) });
  });
}
