import type { AuthTokens, User } from '@gps/shared';
import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

/**
 * Penyimpanan aman (M-01): di Android, SecureStore mengenkripsi nilai dengan kunci
 * dari Android Keystore. AFTER_FIRST_UNLOCK agar token tetap bisa dibaca saat layar
 * terkunci, karena tracking berjalan di background.
 */
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
};

const KEYS = {
  tokens: 'auth_tokens',
  user: 'auth_user',
  installationId: 'device_installation_id',
} as const;

export async function saveTokens(tokens: AuthTokens): Promise<void> {
  await SecureStore.setItemAsync(KEYS.tokens, JSON.stringify(tokens), OPTIONS);
}

export async function loadTokens(): Promise<AuthTokens | null> {
  return parse<AuthTokens>(await SecureStore.getItemAsync(KEYS.tokens, OPTIONS));
}

export async function saveUser(user: User): Promise<void> {
  await SecureStore.setItemAsync(KEYS.user, JSON.stringify(user), OPTIONS);
}

export async function loadUser(): Promise<User | null> {
  return parse<User>(await SecureStore.getItemAsync(KEYS.user, OPTIONS));
}

export async function clearAuth(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(KEYS.tokens, OPTIONS),
    SecureStore.deleteItemAsync(KEYS.user, OPTIONS),
  ]);
}

/** ID instalasi yang stabil selama aplikasi tidak di-uninstall; mengidentifikasi HP di server. */
export async function getInstallationId(): Promise<string> {
  const existing = await SecureStore.getItemAsync(KEYS.installationId, OPTIONS);
  if (existing) return existing;
  const id = randomUUID();
  await SecureStore.setItemAsync(KEYS.installationId, id, OPTIONS);
  return id;
}

function parse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}
