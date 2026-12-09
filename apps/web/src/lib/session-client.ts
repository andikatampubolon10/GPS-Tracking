import type { User } from '@gps/shared';

export interface ClientSession {
  accessToken: string;
  accessTokenExpiresAt: string;
  user: User;
  /** URL backend untuk REST dan Socket.IO dari browser. */
  apiUrl: string;
}

export class SessionError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function postJson<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new SessionError((data as { message?: string } | null)?.message ?? 'Terjadi kesalahan', res.status);
  }
  return data as T;
}

export function login(email: string, password: string): Promise<ClientSession> {
  return postJson('/api/session/login', { email, password });
}

let inflight: Promise<ClientSession> | null = null;

/**
 * Refresh token dirotasi tiap dipakai, jadi refresh tidak boleh berjalan bersamaan:
 * di dalam satu tab digabung lewat promise yang sama, antar tab diserialkan dengan Web Locks
 * sehingga tab kedua memakai cookie yang sudah diperbarui tab pertama.
 */
export function refreshSession(): Promise<ClientSession> {
  inflight ??= (async () => {
    try {
      const run = () => postJson<ClientSession>('/api/session/refresh');
      return 'locks' in navigator ? await navigator.locks.request('gps-session-refresh', run) : await run();
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export async function logout(): Promise<void> {
  await fetch('/api/session/logout', { method: 'POST' });
}
