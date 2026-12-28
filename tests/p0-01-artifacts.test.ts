/**
 * P0-01: an artifact is content chosen by an agent and served from the app's own
 * origin, so it must never execute there.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ row: null as Record<string, unknown> | null }));

vi.mock('@/lib/auth/session', () => ({ getSessionUser: async () => ({ id: 'u', name: 'Humano' }) }));
vi.mock('@/lib/domain/runs', () => ({ getArtifactRow: async () => state.row }));
vi.mock('@/lib/storage', async (original) => ({
  ...(await original<typeof import('@/lib/storage')>()),
  readUpload: async () => Buffer.from('<script>alert(1)</script>'),
}));

import { GET } from '@/app/api/artifacts/[id]/route';
import { artifactCreateSchema } from '@/lib/validation';

const ID = '11111111-1111-4111-8111-111111111111';

function serve(row: Record<string, unknown>) {
  state.row = { id: ID, name: 'a', content: '<script>alert(1)</script>', storagePath: 'x', ...row };
  return GET(new Request(`http://app/api/artifacts/${ID}`), { params: Promise.resolve({ id: ID }) });
}

const ACTIVE = [
  'text/html',
  'TEXT/HTML; charset=utf-8',
  'image/svg+xml',
  'application/xhtml+xml',
  'text/xml',
  'text/javascript',
  'multipart/x-mixed-replace',
];

describe('artifact delivery', () => {
  beforeEach(() => {
    state.row = null;
  });

  for (const kind of ['text', 'url', 'file']) {
    for (const mimeType of ACTIVE) {
      it(`neutralises ${mimeType} (${kind})`, async () => {
        const response = await serve({ kind, mimeType });
        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toBe('application/octet-stream');
        expect(response.headers.get('content-disposition')).toMatch(/^attachment/);
        expect(response.headers.get('x-content-type-options')).toBe('nosniff');
        expect(response.headers.get('content-security-policy')).toContain('sandbox');
      });
    }
  }

  it('still shows passive text inline, as plain text', async () => {
    const response = await serve({ kind: 'text', mimeType: 'text/markdown' });
    expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(response.headers.get('content-disposition')).toMatch(/^inline/);
    expect(response.headers.get('content-security-policy')).toContain("default-src 'none'");
  });

  it('always downloads files, even passive ones', async () => {
    const response = await serve({ kind: 'file', mimeType: 'image/png', name: 'foto ñ".png' });
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('content-disposition')).toMatch(/^attachment; filename="[^"]*"/);
  });

  it('does not fail on a name that cannot travel in a header', async () => {
    const response = await serve({ kind: 'file', mimeType: 'text/plain', name: 'informe 📊\r\n.txt' });
    expect(response.status).toBe(200);
  });
});

describe('artifact MIME validation', () => {
  const parse = (mimeType: string) =>
    artifactCreateSchema.safeParse({ name: 'a', content: 'x', mimeType }).success;

  it('rejects anything that is not a media type', () => {
    for (const bad of ['text/html\r\nX-Evil: 1', 'html', 'text/', 'text/plain, text/html']) {
      expect(parse(bad), bad).toBe(false);
    }
  });

  it('keeps accepting well formed ones', () => {
    for (const good of ['text/plain', 'text/html', 'application/json; charset=utf-8']) {
      expect(parse(good), good).toBe(true);
    }
  });
});
