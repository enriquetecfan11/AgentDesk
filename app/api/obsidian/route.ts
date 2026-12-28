import { json, parseJson, requireApiUser, route } from '@/lib/api/http';
import { getObsidianOverview, updateObsidianSettings } from '@/lib/domain/obsidian';
import { settingsSchema } from '@/lib/obsidian/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/obsidian — configuration, worker state, issues and history. */
export async function GET() {
  return route(async () => {
    await requireApiUser();
    return json(await getObsidianOverview());
  });
}

/** PATCH /api/obsidian */
export async function PATCH(request: Request) {
  return route(async () => {
    await requireApiUser();
    await updateObsidianSettings(await parseJson(request, settingsSchema));
    return json(await getObsidianOverview());
  });
}
