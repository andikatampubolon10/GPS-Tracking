import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import type { LoginResponse } from '@gps/shared';
import { PUBLIC_API_URL, callApi, clientIpFrom, errorMessage, REFRESH_COOKIE, refreshCookieOptions } from '@/lib/server/api';

/** Login admin. Refresh token disimpan di cookie httpOnly; access token dikembalikan ke browser. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { email?: unknown; password?: unknown } | null;

  const res = await callApi('/auth/login', {
    method: 'POST',
    body: { email: body?.email, password: body?.password, client: 'web' },
    clientIp: clientIpFrom(req),
  });
  if (!res.ok) {
    return NextResponse.json({ message: errorMessage(res.data, 'Login gagal') }, { status: res.status });
  }

  const data = res.data as LoginResponse;
  (await cookies()).set(REFRESH_COOKIE, data.refreshToken, refreshCookieOptions);
  return NextResponse.json({
    accessToken: data.accessToken,
    accessTokenExpiresAt: data.accessTokenExpiresAt,
    user: data.user,
    apiUrl: PUBLIC_API_URL,
  });
}
