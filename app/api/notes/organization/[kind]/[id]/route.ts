import { HttpError, json, requireApiUser, requireUuid, route } from '@/lib/api/http';
import { organisationKind } from '@/lib/api/note-organization';
import { getTemplate } from '@/lib/domain/note-organization';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ kind: string; id: string }> };

/** Only templates have a body worth fetching on its own. */
export async function GET(_request: Request, { params }: Context) {
  return route(async () => {
    await requireApiUser();
    const { kind, id } = await params;
    const item = kind === 'templates' ? await getTemplate(requireUuid(id, 'No existe')) : null;
    if (!item) throw new HttpError(404, 'No existe');
    return json({ item });
  });
}

export async function PATCH(request: Request, { params }: Context) {
  return route(async () => {
    await requireApiUser();
    const { kind, id } = await params;
    const item = await organisationKind(kind).update(request, requireUuid(id, 'No existe'));
    return json({ item });
  });
}

export async function DELETE(_request: Request, { params }: Context) {
  return route(async () => {
    await requireApiUser();
    const { kind, id } = await params;
    await organisationKind(kind).remove(requireUuid(id, 'No existe'));
    return new Response(null, { status: 204 });
  });
}
