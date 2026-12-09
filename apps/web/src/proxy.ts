import { type NextRequest, NextResponse } from 'next/server';

const REFRESH_COOKIE = 'gps_refresh';

/**
 * Pemeriksaan optimistis: hanya melihat apakah cookie sesi ada.
 * Validasi sebenarnya terjadi di backend saat token di-refresh.
 */
export function proxy(req: NextRequest) {
  const hasSession = req.cookies.has(REFRESH_COOKIE);
  const { pathname } = req.nextUrl;

  if (pathname.startsWith('/dashboard') && !hasSession) {
    return NextResponse.redirect(new URL('/login', req.url));
  }
  if (pathname === '/login' && hasSession) {
    return NextResponse.redirect(new URL('/dashboard', req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard/:path*', '/login'],
};
