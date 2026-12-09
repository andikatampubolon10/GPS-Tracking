import type { User } from '@gps/shared';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { stopTracking } from '@/tracking/control';
import * as api from './api';
import { clearAuth, loadTokens, loadUser, saveUser } from './secure-storage';

type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'signedIn'; user: User; consentRequired: boolean };

interface AuthContextValue {
  state: AuthState;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  acceptConsent: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus dipakai di dalam <AuthProvider>');
  return ctx;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [tokens, cachedUser] = await Promise.all([loadTokens(), loadUser()]);
      if (!tokens || !cachedUser) {
        if (!cancelled) setState({ status: 'signedOut' });
        return;
      }
      // Pakai data tersimpan dulu agar aplikasi tetap terbuka saat offline.
      if (!cancelled) {
        setState({ status: 'signedIn', user: cachedUser, consentRequired: cachedUser.consentAcceptedAt === null });
      }
      try {
        const me = await api.fetchMe();
        await saveUser(me);
        if (!cancelled) setState({ status: 'signedIn', user: me, consentRequired: me.consentRequired });
      } catch (err) {
        // Sesi ditolak server (dicabut, akun nonaktif): keluar. Error jaringan diabaikan.
        if (err instanceof api.ApiError && (err.status === 401 || err.status === 403)) {
          await stopTracking().catch(() => {});
          await clearAuth();
          if (!cancelled) setState({ status: 'signedOut' });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const res = await api.login(email, password);
    await saveUser(res.user);
    setState({ status: 'signedIn', user: res.user, consentRequired: res.consentRequired });
  }, []);

  // M-03: tracking hanya berhenti saat logout. Sisa antrian dikirim dulu selagi token masih ada.
  const signOut = useCallback(async () => {
    await stopTracking().catch(() => {});
    await api.logout();
    setState({ status: 'signedOut' });
  }, []);

  const acceptConsent = useCallback(async () => {
    const user = await api.acceptConsent();
    await saveUser(user);
    setState({ status: 'signedIn', user, consentRequired: false });
  }, []);

  const value = useMemo(() => ({ state, signIn, signOut, acceptConsent }), [state, signIn, signOut, acceptConsent]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
