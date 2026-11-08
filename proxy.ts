import { NextRequest, NextResponse } from 'next/server';
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const api = process.env.NEXT_PUBLIC_API_URL;
  const apiOrigin = api ? new URL(api).origin : request.nextUrl.origin;
  const dev = process.env.NODE_ENV === 'development';
  const policy = [
    "default-src 'self'", `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'", `img-src 'self' ${apiOrigin} data: blob:`, "font-src 'self'",
    `connect-src 'self' ${apiOrigin}${dev ? ' ws: wss:' : ''}`, "object-src 'none'", "base-uri 'self'",
    "form-action 'self'", "frame-ancestors 'self'", "worker-src 'self'", "manifest-src 'self'",
  ].join('; ');
  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce); headers.set('Content-Security-Policy', policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', policy);
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|icons/|sw.js|manifest.webmanifest).*)'] };
