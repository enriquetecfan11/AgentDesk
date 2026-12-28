import { NextResponse, type NextRequest } from 'next/server';

/**
 * Content-Security-Policy for the pages, with a fresh nonce per request.
 *
 * The point is that markup which somehow reaches the app's origin cannot run a
 * script or ship data elsewhere. API responses are left out: artifacts set
 * their own, stricter policy.
 *
 * No `upgrade-insecure-requests`: this is served over plain HTTP on a LAN.
 */
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const isDev = process.env.NODE_ENV === 'development';

  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    // Inline styles come from React, Radix and Swagger UI; unpkg serves the
    // stylesheet of /docs (its script is covered by 'strict-dynamic').
    "style-src 'self' 'unsafe-inline' https://unpkg.com",
    // Notes may embed images from anywhere.
    "img-src 'self' data: blob: http: https:",
    "font-src 'self' data:",
    `connect-src 'self'${isDev ? ' ws:' : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  // Next reads the nonce from here and stamps it on its own scripts.
  requestHeaders.set('Content-Security-Policy', policy);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', policy);
  return response;
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|icon.svg|favicon.ico).*)'],
};
