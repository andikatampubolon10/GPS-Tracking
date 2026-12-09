import type { LocationPoint } from '@gps/shared';
import { describe, expect, it } from 'vitest';
import { screenPoints } from './screen-points';

const NOW = Date.parse('2026-12-09T08:00:00Z');

function pt(secondsAgo: number, over: Partial<LocationPoint> = {}): LocationPoint {
  return {
    lat: -6.2,
    lng: 106.8,
    accuracy: 8,
    speed: 5,
    heading: 90,
    battery: 80,
    recordedAt: new Date(NOW - secondsAgo * 1000).toISOString(),
    ...over,
  };
}

describe('screenPoints', () => {
  it('menerima titik wajar dan mengurutkan berdasarkan waktu', () => {
    const res = screenPoints([pt(5), pt(10, { lat: -6.2001 })], { now: NOW });
    expect(res.rejected).toEqual([]);
    expect(res.accepted.map((a) => a.index)).toEqual([1, 0]);
  });

  it('menolak timestamp di masa depan dan yang terlalu lama', () => {
    const res = screenPoints([pt(-600), pt(8 * 24 * 3600)], { now: NOW });
    expect(res.rejected).toEqual([
      { index: 0, reason: 'future_timestamp' },
      { index: 1, reason: 'too_old' },
    ]);
  });

  it('menolak akurasi sangat buruk dan kecepatan laporan yang tidak wajar', () => {
    const res = screenPoints([pt(5, { accuracy: 900 }), pt(6, { speed: 80 })], { now: NOW });
    expect(res.rejected.map((r) => r.reason)).toEqual(['low_accuracy', 'implausible_speed']);
  });

  it('membuang lompatan GPS (drift) berdasarkan jarak antar titik', () => {
    // ~11 km dalam 5 detik.
    const res = screenPoints([pt(10), pt(5, { lat: -6.3 }), pt(0, { lat: -6.2002 })], { now: NOW });
    expect(res.rejected).toEqual([{ index: 1, reason: 'implausible_speed' }]);
    expect(res.accepted).toHaveLength(2);
  });

  it('memakai titik terakhir dari server sebagai acuan', () => {
    const previous = { lat: -6.2, lng: 106.8, accuracy: 5, recordedAtMs: NOW - 10_000 };
    const res = screenPoints([pt(5, { lat: -6.5 })], { now: NOW, previous });
    expect(res.rejected).toEqual([{ index: 0, reason: 'implausible_speed' }]);
  });

  it('tidak membandingkan titik antrian lama dengan acuan yang lebih baru', () => {
    const previous = { lat: -6.5, lng: 106.8, accuracy: 5, recordedAtMs: NOW - 1_000 };
    const res = screenPoints([pt(3600)], { now: NOW, previous });
    expect(res.accepted).toHaveLength(1);
  });

  it('toleransi radius akurasi agar titik kurang akurat tidak terbuang', () => {
    // 300 m dalam 5 detik (60 m/s) tetapi akurasi masing-masing 150 m.
    const res = screenPoints([pt(10, { accuracy: 150 }), pt(5, { lat: -6.2027, accuracy: 150 })], { now: NOW });
    expect(res.rejected).toEqual([]);
  });
});
