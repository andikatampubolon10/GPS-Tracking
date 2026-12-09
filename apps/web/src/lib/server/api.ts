import 'server-only';

/** URL backend dari sisi server Next (route handler). */
export const API_URL = process.env.API_URL ?? 'http://localhost:3000';

/**
 * URL backend yang dipanggil langsung dari browser (REST + Socket.IO). Dibaca saat runtime,
 * sehingga image web yang sama bisa dipakai di host mana pun.
 */
export const PUBLIC_API_URL = process.env.PUBLIC_API_URL ?? API_URL;

export const REFRESH_COOKIE = 'gps_refresh';

const REFRESH_COOKIE_MAX_AGE = 60 * 24 * 60 * 60; // 60 hari, sama dengan REFRESH_TOKEN_TTL_DAYS di api

export const refreshCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/',
  maxAge: REFRESH_COOKIE_MAX_AGE,
};

/** Panggil backend dan kembalikan status + body JSON (bila ada). */
export async function callApi(
  path: string,
  init: { method?: string; body?: unknown; accessToken?: string; clientIp?: string } = {},
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (init.accessToken) headers.authorization = `Bearer ${init.accessToken}`;
  if (init.clientIp) headers['x-forwarded-for'] = init.clientIp;

  try {
    const res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: 'no-store',
    });
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 503, data: { message: 'Server tidak bisa dihubungi' } };
  }
}

/** Ambil pesan error dari respons NestJS ({ message: string | string[] }). */
export function errorMessage(data: unknown, fallback = 'Terjadi kesalahan'): string {
  const msg = (data as { message?: unknown } | null)?.message;
  if (Array.isArray(msg)) return msg.join(', ');
  return typeof msg === 'string' ? msg : fallback;
}

/**
 * IP klien asli. Di produksi Nginx menambahkan IP klien di entri terakhir X-Forwarded-For;
 * entri sebelumnya bisa dipalsukan sehingga diabaikan.
 */
export function clientIpFrom(req: Request): string | undefined {
  const xff = req.headers.get('x-forwarded-for');
  return xff?.split(',').pop()?.trim() || undefined;
}
