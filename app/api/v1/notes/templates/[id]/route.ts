import { HttpError, json, requireUuid, route } from '@/lib/api/http';
import { NOTE_READ_SCOPES } from '@/lib/agent-token';
import { requireAgent } from '@/lib/auth/agent';
import { getTemplate } from '@/lib/domain/note-organization';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** GET /api/v1/notes/templates/:id */
export async function GET(request: Request, { params }: Context) {
  return route(async () => {
    await requireAgent(request, [...NOTE_READ_SCOPES, 'notes:create']);
    const id = requireUuid((await params).id, 'Plantilla no encontrada');

    const template = await getTemplate(id);
    if (!template) throw new HttpError(404, 'Plantilla no encontrada');

    return json(template);
  });
}
