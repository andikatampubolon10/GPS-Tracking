import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import type { AuthTokens, User } from '@gps/shared';
import { PUBLIC_API_URL, callApi, errorMessage, REFRESH_COOKIE, refreshCookieOptions } from '@/lib/server/api';

/** Tukar refresh token di cookie dengan access token baru (token dirotasi). */
export async function POST() {
  const store = await cookies();
  const refreshToken = store.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) return NextResponse.json({ message: 'Belum login' }, { status: 401 });

  const res = await callApi('/auth/refresh', { method: 'POST', body: { refreshToken } });
  if (!res.ok) {
    // Hanya hapus cookie bila token memang ditolak, bukan saat server sedang tidak bisa dihubungi.
    if (res.status === 401) store.delete(REFRESH_COOKIE);
    return NextResponse.json({ message: errorMessage(res.data, 'Sesi berakhir') }, { status: res.status });
  }

  const tokens = res.data as AuthTokens;
  store.set(REFRESH_COOKIE, tokens.refreshToken, refreshCookieOptions);

  const me = await callApi('/auth/me', { accessToken: tokens.accessToken });
  if (!me.ok) {
    return NextResponse.json({ message: errorMessage(me.data, 'Sesi berakhir') }, { status: me.status });
  }

  return NextResponse.json({
    accessToken: tokens.accessToken,
    accessTokenExpiresAt: tokens.accessTokenExpiresAt,
    user: me.data as User,
    apiUrl: PUBLIC_API_URL,
  });
}
