import { json, parseJson, requireApiUser, route } from '@/lib/api/http';
import { requestVaultJob } from '@/lib/domain/obsidian';
import { vaultJobSchema } from '@/lib/obsidian/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/obsidian/jobs — scan the vaults, or make a note from a file. */
export async function POST(request: Request) {
  return route(async () => {
    const user = await requireApiUser();
    const input = await parseJson(request, vaultJobSchema);
    const jobId = await requestVaultJob(input, { id: user.id, name: user.name });
    return json({ jobId }, { status: 202 });
  });
}
