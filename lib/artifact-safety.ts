/**
 * How an artifact is allowed to leave this origin.
 *
 * Name, MIME type and body are all chosen by an agent, and the response is
 * served from the same origin as the human's session. So the declared type is
 * never trusted to decide whether a browser may interpret the bytes: only a
 * short list of passive types keeps its meaning, and everything else travels as
 * an opaque download.
 */
import { safeFileName } from '@/lib/storage';

/** Readable as plain text without any risk of being executed. */
const TEXTUAL = new Set([
  'text/plain',
  'text/markdown',
  'text/csv',
  'text/uri-list',
  'application/json',
]);

/** May keep their own type, but only as a download. */
const DOWNLOADABLE = new Set([
  ...TEXTUAL,
  'application/pdf',
  'application/zip',
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
]);

const ARTIFACT_CSP = "default-src 'none'; sandbox; frame-ancestors 'none'";

function essence(mimeType: string | null | undefined): string {
  return (mimeType ?? '').split(';')[0].trim().toLowerCase();
}

export function artifactHeaders(artifact: {
  kind: 'file' | 'text' | 'url';
  mimeType: string | null;
  name: string;
}): Record<string, string> {
  const type = essence(artifact.mimeType) || 'text/plain';

  // Inline text can be read in the tab, always as text/plain. Files are
  // downloads whatever they claim to be.
  const inline = artifact.kind !== 'file' && TEXTUAL.has(type);
  const contentType = inline
    ? 'text/plain; charset=utf-8'
    : artifact.kind === 'file' && DOWNLOADABLE.has(type)
      ? type
      : 'application/octet-stream';

  // `filename` is the ASCII fallback; `filename*` carries the real name.
  const encoded = encodeURIComponent(artifact.name.toWellFormed()).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );

  return {
    'Content-Type': contentType,
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${safeFileName(artifact.name)}"; filename*=UTF-8''${encoded}`,
    'Content-Security-Policy': ARTIFACT_CSP,
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Cache-Control': 'no-store',
  };
}
