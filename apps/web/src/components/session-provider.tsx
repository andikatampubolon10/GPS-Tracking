'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { type ClientSession, logout as logoutRequest, refreshSession, SessionError } from '@/lib/session-client';

/** Refresh access token sekian ms sebelum kedaluwarsa. */
const REFRESH_MARGIN_MS = 60_000;
const RETRY_MS = 15_000;

interface SessionContextValue {
  session: ClientSession;
  logout: () => Promise<void>;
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

  useEffect(() => {
    let cancelled = false;

    const schedule = (delay: number) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(load, Math.max(delay, 5_000));
    };

    async function load() {
      try {
        const next = await refreshSession();
        if (cancelled) return;
        setSession(next);
        setError(null);
        schedule(Date.parse(next.accessTokenExpiresAt) - Date.now() - REFRESH_MARGIN_MS);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof SessionError && (err.status === 401 || err.status === 403)) {
          router.replace('/login');
          return;
        }
        // Server sementara tidak bisa dihubungi: tetap di halaman dan coba lagi.
        setError(err instanceof Error ? err.message : 'Gagal memuat sesi');
        schedule(RETRY_MS);
      }
    }

    void load();
    return () => {
      cancelled = true;
      clearTimeout(timer.current);
    };
  }, [router]);

  const logout = useCallback(async () => {
    clearTimeout(timer.current);
    await logoutRequest();
    router.replace('/login');
  }, [router]);

  if (!session) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
        {error ? `${error}. Mencoba lagi…` : 'Memuat sesi…'}
      </div>
    );
  }

  return <SessionContext.Provider value={{ session, logout }}>{children}</SessionContext.Provider>;
}
