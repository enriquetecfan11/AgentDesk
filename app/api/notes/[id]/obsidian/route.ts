import { json, parseJson, requireApiUser, requireUuid, route } from '@/lib/api/http';
import { getNoteSync, requestNoteSync, unlinkNote } from '@/lib/domain/obsidian';
import { noteSyncSchema } from '@/lib/obsidian/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** GET /api/notes/:id/obsidian */
export async function GET(_request: Request, { params }: Context) {
  return route(async () => {
    await requireApiUser();
    return json(await getNoteSync(requireUuid((await params).id, 'Nota no encontrada')));
  });
}

/** POST /api/notes/:id/obsidian — a person asks the worker to act. */
export async function POST(request: Request, { params }: Context) {
  return route(async () => {
    const user = await requireApiUser();
    const id = requireUuid((await params).id, 'Nota no encontrada');
    const input = await parseJson(request, noteSyncSchema);
    const jobId = await requestNoteSync(id, input, { id: user.id, name: user.name });
    return json({ jobId }, { status: 202 });
  });
}

/** DELETE /api/notes/:id/obsidian — forgets the link; the file stays. */
export async function DELETE(_request: Request, { params }: Context) {
  return route(async () => {
    const user = await requireApiUser();
    const id = requireUuid((await params).id, 'Nota no encontrada');
    await unlinkNote(id, { id: user.id, name: user.name });
    return json({ ok: true });
  });
}
