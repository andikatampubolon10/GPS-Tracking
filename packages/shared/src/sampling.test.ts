import { describe, expect, it } from 'vitest';
import { type KeptSample, shouldKeep } from './sampling';

const T0 = 1_000_000;
const last: KeptSample = { lat: -6.2, lng: 106.8, time: T0 };

function sample(seconds: number, over: { lat?: number; speed?: number | null; accuracy?: number } = {}) {
  return { lat: -6.2, lng: 106.8, accuracy: 8, speed: 0, time: T0 + seconds * 1000, ...over };
}

describe('shouldKeep', () => {
  it('selalu menyimpan titik pertama', () => {
    expect(shouldKeep(sample(0), null)).toBe(true);
  });

  it('bergerak: simpan tiap ~5 detik', () => {
    expect(shouldKeep(sample(5, { speed: 4 }), last)).toBe(true);
    expect(shouldKeep(sample(2, { speed: 4 }), last)).toBe(false);
  });

  it('bergerak terdeteksi dari jarak walau kecepatan tidak tersedia', () => {
    // ~22 m
    expect(shouldKeep(sample(5, { lat: -6.2002, speed: null }), last)).toBe(true);
  });

  it('diam: hanya heartbeat tiap 60 detik', () => {
    expect(shouldKeep(sample(5), last)).toBe(false);
    expect(shouldKeep(sample(30), last)).toBe(false);
    expect(shouldKeep(sample(60), last)).toBe(true);
  });

  it('jitter GPS dalam radius akurasi dianggap diam', () => {
    // ~22 m tetapi akurasi 40 m
    expect(shouldKeep(sample(5, { lat: -6.2002, accuracy: 40 }), last)).toBe(false);
  });

  it('mengabaikan titik yang lebih lama dari titik terakhir', () => {
    expect(shouldKeep(sample(-5, { speed: 4 }), last)).toBe(false);
  });
});
