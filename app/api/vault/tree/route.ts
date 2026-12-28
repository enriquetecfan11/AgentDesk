import { json, requireApiUser, route } from '@/lib/api/http';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { countPendingProposals, listDeleted, listEntries } from '@/lib/domain/vault';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/vault/tree — both vaults' entries, deleted files and pending proposals. */
export async function GET() {
  return route(async () => {
    await requireApiUser();
    const [entries, deleted, pending] = await Promise.all([
      listEntries(HUMAN_VIEWER),
      listDeleted(HUMAN_VIEWER),
      countPendingProposals(),
    ]);
    return json({ entries, deleted, pending });
  });
}
