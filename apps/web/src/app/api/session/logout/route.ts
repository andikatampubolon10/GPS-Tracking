import { cookies } from 'next/headers';
import { REFRESH_COOKIE, callApi } from '@/lib/server/api';

export async function POST() {
  const store = await cookies();
  const refreshToken = store.get(REFRESH_COOKIE)?.value;
  if (refreshToken) await callApi('/auth/logout', { method: 'POST', body: { refreshToken } });
  store.delete(REFRESH_COOKIE);
  return new Response(null, { status: 204 });
}
