import { describe, expect, it } from 'vitest';
import { distanceMeters } from './geo';

describe('distanceMeters', () => {
  it('nol untuk titik yang sama', () => {
    expect(distanceMeters({ lat: -6.2, lng: 106.8 }, { lat: -6.2, lng: 106.8 })).toBe(0);
  });

  it('Monas ke Bundaran HI sekitar 2,3 km', () => {
    const d = distanceMeters({ lat: -6.175392, lng: 106.827153 }, { lat: -6.195069, lng: 106.823072 });
    expect(d).toBeGreaterThan(2_150);
    expect(d).toBeLessThan(2_350);
  });

  it('1 derajat lintang sekitar 111 km', () => {
    expect(distanceMeters({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(111_195, -2);
  });
});
