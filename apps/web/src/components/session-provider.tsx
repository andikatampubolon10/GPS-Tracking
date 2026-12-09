'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, type ApiRequest, requestJson } from '@/lib/api-client';
import { type ClientSession, logout as logoutRequest, refreshSession, SessionError } from '@/lib/session-client';

/** Refresh access token sekian ms sebelum kedaluwarsa. */
const REFRESH_MARGIN_MS = 60_000;
const RETRY_MS = 15_000;

interface SessionContextValue {
  session: ClientSession;
  logout: () => Promise<void>;
  /** Access token yang masih berlaku; diperbarui dulu bila hampir kedaluwarsa. */
  getAccessToken: () => Promise<string>;
  /** Panggil backend dengan access token; diulang sekali dengan token baru bila 401. */
  api: <T>(path: string, init?: ApiRequest) => Promise<T>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession harus dipakai di dalam <SessionProvider>');
  return ctx;
}

/** Memuat sesi admin dari cookie dan memperbarui access token sebelum kedaluwarsa. */
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<ClientSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const current = useRef<ClientSession | null>(null);

  const schedule = useRef<(delay: number) => void>(() => {});

  /** Ambil token baru dan simpan; dipakai timer maupun saat backend menolak token. */
  const renew = useCallback(async (): Promise<ClientSession> => {
    const next = await refreshSession();
    current.current = next;
    setSession(next);
    setError(null);
    schedule.current(Date.parse(next.accessTokenExpiresAt) - Date.now() - REFRESH_MARGIN_MS);
    return next;
  }, []);

  useEffect(() => {
    let cancelled = false;

    schedule.current = (delay: number) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(load, Math.max(delay, 5_000));
    };

    async function load() {
      try {
        await renew();
      } catch (err) {
        if (cancelled) return;
        if (err instanceof SessionError && (err.status === 401 || err.status === 403)) {
          router.replace('/login');
          return;
        }
        // Server sementara tidak bisa dihubungi: tetap di halaman dan coba lagi.
        setError(err instanceof Error ? err.message : 'Gagal memuat sesi');
        schedule.current(RETRY_MS);
      }
    }

    void load();
    return () => {
      cancelled = true;
      clearTimeout(timer.current);
    };
  }, [router, renew]);

  const logout = useCallback(async () => {
    clearTimeout(timer.current);
    await logoutRequest();
    router.replace('/login');
  }, [router]);

  const getAccessToken = useCallback(async () => {
    const s = current.current;
    if (s && Date.parse(s.accessTokenExpiresAt) - Date.now() > 10_000) return s.accessToken;
    return (await renew()).accessToken;
  }, [renew]);

  const api = useCallback(
    async <T,>(path: string, init?: ApiRequest): Promise<T> => {
      const s = current.current!;
      try {
        return await requestJson<T>(s.apiUrl, path, await getAccessToken(), init);
      } catch (err) {
        if (!(err instanceof ApiError) || err.status !== 401) throw err;
        const next = await renew().catch(() => {
          router.replace('/login');
          throw err;
        });
        return requestJson<T>(next.apiUrl, path, next.accessToken, init);
      }
    },
    [getAccessToken, renew, router],
  );

  const value = useMemo(
    () => (session ? { session, logout, getAccessToken, api } : null),
    [session, logout, getAccessToken, api],
  );

  if (!value) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
        {error ? `${error}. Mencoba lagi…` : 'Memuat sesi…'}
      </div>
    );
  }

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
