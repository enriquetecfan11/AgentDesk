import { json, requireApiUser, route } from '@/lib/api/http';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { listOrganization } from '@/lib/domain/note-organization';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return route(async () => {
    await requireApiUser();
    return json(await listOrganization(HUMAN_VIEWER));
  });
}
