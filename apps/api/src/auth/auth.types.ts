import type { Role } from '@gps/shared';

/** Isi access token JWT. */
export interface AccessTokenPayload {
  /** ID user. */
  sub: string;
  role: Role;
  /** ID sesi (refresh token) asal token ini. */
  sid: string;
  /** ID device; hanya ada untuk login dari mobile. */
  did?: string;
}

/** User yang sudah terautentikasi, dipasang ke request oleh AuthGuard. */
export interface AuthUser {
  id: string;
  role: Role;
  sessionId: string;
  deviceId?: string;
}
