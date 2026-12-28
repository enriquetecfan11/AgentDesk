import { json, parseJson, requireApiUser, route } from '@/lib/api/http';
import { createRule } from '@/lib/domain/obsidian';
import { ruleSchema } from '@/lib/obsidian/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/obsidian/rules */
export async function POST(request: Request) {
  return route(async () => {
    await requireApiUser();
    await createRule(await parseJson(request, ruleSchema));
    return json({ ok: true }, { status: 201 });
  });
}
