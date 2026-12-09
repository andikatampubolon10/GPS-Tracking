import { describe, expect, it } from 'vitest';
import { historyQuerySchema, locationBatchSchema, loginRequestSchema } from './schemas';

const point = {
  lat: -6.2,
  lng: 106.8,
  accuracy: 8,
  speed: 4.2,
  heading: 90,
  battery: 80,
  recordedAt: '2026-12-09T08:00:00.000+07:00',
};

describe('loginRequestSchema', () => {
  it('mewajibkan device untuk login mobile', () => {
    const res = loginRequestSchema.safeParse({ email: 'a@b.co', password: 'x', client: 'mobile' });
    expect(res.success).toBe(false);
  });

  it('menerima login web tanpa device', () => {
    const res = loginRequestSchema.safeParse({ email: 'a@b.co', password: 'x', client: 'web' });
    expect(res.success).toBe(true);
  });
});

describe('locationBatchSchema', () => {
  it('menerima 1–100 titik', () => {
    expect(locationBatchSchema.safeParse({ points: [point] }).success).toBe(true);
    expect(locationBatchSchema.safeParse({ points: [] }).success).toBe(false);
    expect(locationBatchSchema.safeParse({ points: Array(101).fill(point) }).success).toBe(false);
  });

  it('menolak koordinat di luar jangkauan', () => {
    expect(locationBatchSchema.safeParse({ points: [{ ...point, lat: 91 }] }).success).toBe(false);
  });
});

describe('historyQuerySchema', () => {
  it('menolak from setelah to', () => {
    const res = historyQuerySchema.safeParse({
      from: '2026-12-09T10:00:00Z',
      to: '2026-12-09T09:00:00Z',
    });
    expect(res.success).toBe(false);
  });
});
