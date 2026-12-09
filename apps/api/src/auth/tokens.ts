import { createHash, randomBytes } from 'node:crypto';

/** Refresh token acak 256-bit. Hanya hash-nya yang disimpan di database. */
export function generateRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
