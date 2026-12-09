import { hash, verify } from '@node-rs/argon2';

// Parameter argon2id sesuai rekomendasi OWASP (19 MiB, 2 iterasi).
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

export function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  return verify(passwordHash, password);
}
