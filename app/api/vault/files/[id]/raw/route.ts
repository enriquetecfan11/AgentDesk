import { requireApiUser, requireUuid, route } from '@/lib/api/http';
import { artifactHeaders } from '@/lib/artifact-safety';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { getAttachment } from '@/lib/domain/vault';
import { baseName } from '@/lib/vault/meta';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

const TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  pdf: 'application/pdf',
};

/**
 * GET /api/vault/files/:id/raw — an attachment's bytes. Served like an
 * artifact: nothing a vault holds is ever interpreted on this origin.
 */
export async function GET(_request: Request, { params }: Context) {
  return route(async () => {
    await requireApiUser();
    const id = requireUuid((await params).id, 'No existe el archivo');
    const { path, bytes } = await getAttachment(HUMAN_VIEWER, id);
    const name = baseName(path);
    const mimeType = TYPES[name.slice(name.lastIndexOf('.') + 1).toLowerCase()] ?? null;
    return new Response(new Uint8Array(bytes), {
      headers: {
        ...artifactHeaders({ kind: 'file', mimeType, name }),
        'Content-Length': String(bytes.length),
      },
    });
  });
}
