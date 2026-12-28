import { json, requireApiUser, route } from '@/lib/api/http';
import { organisationKind } from '@/lib/api/note-organization';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ kind: string }> };

export async function POST(request: Request, { params }: Context) {
  return route(async () => {
    await requireApiUser();
    const item = await organisationKind((await params).kind).create(request);
    return json({ item }, { status: 201 });
  });
}
