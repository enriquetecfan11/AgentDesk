import { HttpError, requireUuid, route } from '@/lib/api/http';
import { artifactHeaders } from '@/lib/artifact-safety';
import { getSessionUser } from '@/lib/auth/session';
import { requireAgent } from '@/lib/auth/agent';
import { getArtifactRow } from '@/lib/domain/runs';
import { readUpload } from '@/lib/storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/**
 * GET /api/artifacts/:id
 *
 * Passive text comes back inline as text/plain; everything else is a download.
 * Accepts either a session cookie (the UI) or a bearer token with `runs:read`
 * (an agent fetching what another agent produced).
 */
export async function GET(request: Request, { params }: Context) {
  return route(async () => {
    const id = requireUuid((await params).id, 'Artefacto no encontrado');

    const session = await getSessionUser();
    if (!session) await requireAgent(request, 'runs:read');

    const row = await getArtifactRow(id);
    if (!row) throw new HttpError(404, 'Artefacto no encontrado');

    // Never the stored MIME type straight onto the wire: see lib/artifact-safety.
    const headers = artifactHeaders(row);

    if (row.kind === 'text' || row.kind === 'url') {
      return new Response(row.content ?? '', { headers });
    }

    if (!row.storagePath) throw new HttpError(404, 'El artefacto no tiene fichero asociado');

    const bytes = await readUpload(row.storagePath);

    return new Response(new Uint8Array(bytes), {
      headers: { ...headers, 'Content-Length': String(bytes.length) },
    });
  });
}
