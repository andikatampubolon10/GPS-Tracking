import {
  type AuthTokens,
  type DeviceInfo,
  type LoginResponse,
  PRIVACY_POLICY_VERSION,
  type User,
} from '@gps/shared';
import * as Application from 'expo-application';
import * as Device from 'expo-device';
import { API_URL } from './config';
import { clearAuth, getInstallationId, loadTokens, saveTokens } from './secure-storage';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Access token diperbarui bila sisa umurnya kurang dari ini. */
const REFRESH_MARGIN_MS = 60_000;

async function request<T>(path: string, init: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        accept: 'application/json',
        ...(init.body !== undefined && { 'content-type': 'application/json' }),
        ...(init.token && { authorization: `Bearer ${init.token}` }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError('Tidak ada koneksi ke server', 0);
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const msg = (data as { message?: unknown } | null)?.message;
    throw new ApiError(Array.isArray(msg) ? msg.join(', ') : typeof msg === 'string' ? msg : 'Terjadi kesalahan', res.status);
  }
  return data as T;
}

async function deviceInfo(): Promise<DeviceInfo> {
  return {
    installationId: await getInstallationId(),
    model: [Device.manufacturer, Device.modelName].filter(Boolean).join(' ') || undefined,
    androidVersion: Device.osVersion ?? undefined,
    appVersion: Application.nativeApplicationVersion ?? undefined,
  };
}

export async function login(email: string, password: string): Promise<LoginResponse> {
  const res = await request<LoginResponse>('/auth/login', {
    method: 'POST',
    body: { email, password, client: 'mobile', device: await deviceInfo() },
  });
  await saveTokens({
    accessToken: res.accessToken,
    refreshToken: res.refreshToken,
    accessTokenExpiresAt: res.accessTokenExpiresAt,
  });
  return res;
}

let inflightRefresh: Promise<AuthTokens> | null = null;

/** Refresh token dirotasi tiap dipakai, jadi refresh tidak boleh berjalan bersamaan. */
function refreshTokens(refreshToken: string): Promise<AuthTokens> {
  inflightRefresh ??= request<AuthTokens>('/auth/refresh', { method: 'POST', body: { refreshToken } })
    .then(async (tokens) => {
      await saveTokens(tokens);
      return tokens;
    })
    .finally(() => {
      inflightRefresh = null;
    });
  return inflightRefresh;
}

/** Access token yang masih berlaku; diperbarui otomatis bila hampir kedaluwarsa. */
export async function getAccessToken(): Promise<string> {
  const tokens = await loadTokens();
  if (!tokens) throw new ApiError('Belum login', 401);
  if (Date.parse(tokens.accessTokenExpiresAt) - Date.now() > REFRESH_MARGIN_MS) {
    return tokens.accessToken;
  }
  return (await refreshTokens(tokens.refreshToken)).accessToken;
}

/** Request terautentikasi, dengan satu kali percobaan ulang setelah refresh bila token ditolak. */
export async function authRequest<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  try {
    return await request<T>(path, { ...init, token: await getAccessToken() });
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 401) throw err;
    const tokens = await loadTokens();
    if (!tokens) throw err;
    const fresh = await refreshTokens(tokens.refreshToken);
    return request<T>(path, { ...init, token: fresh.accessToken });
  }
}

export function fetchMe(): Promise<User & { consentRequired: boolean }> {
  return authRequest('/auth/me');
}

export function acceptConsent(): Promise<User> {
  return authRequest('/auth/consent', { method: 'POST', body: { policyVersion: PRIVACY_POLICY_VERSION } });
}

/** Logout menghentikan tracking (M-03). Token lokal selalu dihapus walau server tidak terjangkau. */
export async function logout(): Promise<void> {
  const tokens = await loadTokens();
  if (tokens) {
    await request('/auth/logout', { method: 'POST', body: { refreshToken: tokens.refreshToken } }).catch(() => {});
  }
  await clearAuth();
}
