import { describe, expect, it } from 'vitest';
import { extractBearer } from './auth.guard';
import { generateRefreshToken, hashToken } from './tokens';

describe('extractBearer', () => {
  it('mengambil token dari header Bearer', () => {
    expect(extractBearer('Bearer abc.def')).toBe('abc.def');
    expect(extractBearer('bearer abc')).toBe('abc');
  });

  it('mengabaikan header yang tidak valid', () => {
    expect(extractBearer(undefined)).toBeUndefined();
    expect(extractBearer('Basic abc')).toBeUndefined();
    expect(extractBearer('Bearer')).toBeUndefined();
  });
});

describe('refresh token', () => {
  it('acak dan hash-nya deterministik', () => {
    const a = generateRefreshToken();
    const b = generateRefreshToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(43);
    expect(hashToken(a)).toBe(hashToken(a));
    expect(hashToken(a)).not.toBe(hashToken(b));
  });
});
