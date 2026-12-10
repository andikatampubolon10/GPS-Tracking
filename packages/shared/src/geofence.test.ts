import { describe, expect, it } from 'vitest';
import { distanceToRingMeters, pointInRing, type Position, ringBBox, ringSelfIntersects } from './geo';
import { polygonSchema, updateGeofenceSchema } from './schemas';

const square: Position[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
  [0, 0],
];

describe('pointInRing', () => {
  it('di dalam dan di luar persegi', () => {
    expect(pointInRing([0.5, 0.5], square)).toBe(true);
    expect(pointInRing([1.5, 0.5], square)).toBe(false);
    expect(pointInRing([0.5, -0.1], square, ringBBox(square))).toBe(false);
  });

  it('poligon cekung (bentuk U)', () => {
    const u: Position[] = [
      [0, 0],
      [3, 0],
      [3, 3],
      [2, 3],
      [2, 1],
      [1, 1],
      [1, 3],
      [0, 3],
    ];
    expect(pointInRing([0.5, 2], u)).toBe(true);
    expect(pointInRing([1.5, 2], u)).toBe(false);
    expect(pointInRing([1.5, 0.5], u)).toBe(true);
  });
});

describe('ringSelfIntersects', () => {
  it('persegi biasa tidak memotong', () => {
    expect(ringSelfIntersects(square)).toBe(false);
  });

  it('bentuk dasi kupu-kupu memotong', () => {
    expect(
      ringSelfIntersects([
        [0, 0],
        [1, 1],
        [1, 0],
        [0, 1],
        [0, 0],
      ]),
    ).toBe(true);
  });

  it('segitiga tidak memotong', () => {
    expect(
      ringSelfIntersects([
        [0, 0],
        [1, 0],
        [0, 1],
        [0, 0],
      ]),
    ).toBe(false);
  });
});

describe('polygonSchema', () => {
  const poly = (coords: Position[]) => ({ type: 'Polygon' as const, coordinates: [coords] });

  it('menerima persegi tertutup', () => {
    expect(polygonSchema.safeParse(poly(square)).success).toBe(true);
  });

  it('menolak ring yang tidak tertutup', () => {
    expect(polygonSchema.safeParse(poly(square.slice(0, 4).concat([[0, 0.5]]))).success).toBe(false);
  });

  it('menolak kurang dari 3 titik sudut unik', () => {
    expect(
      polygonSchema.safeParse(
        poly([
          [0, 0],
          [1, 1],
          [1, 1],
          [0, 0],
        ]),
      ).success,
    ).toBe(false);
  });

  it('menolak garis yang saling memotong', () => {
    const r = polygonSchema.safeParse(
      poly([
        [0, 0],
        [1, 1],
        [1, 0],
        [0, 1],
        [0, 0],
      ]),
    );
    expect(r.success).toBe(false);
  });

  it('menolak koordinat di luar jangkauan', () => {
    expect(
      polygonSchema.safeParse(
        poly([
          [0, 0],
          [200, 0],
          [1, 1],
          [0, 0],
        ]),
      ).success,
    ).toBe(false);
  });
});

describe('updateGeofenceSchema', () => {
  it('menolak body kosong', () => {
    expect(updateGeofenceSchema.safeParse({}).success).toBe(false);
  });
  it('menerima nonaktifkan saja', () => {
    expect(updateGeofenceSchema.safeParse({ isActive: false }).success).toBe(true);
  });
});

describe('distanceToRingMeters', () => {
  // Persegi ±1,1 km di Jakarta.
  const area: Position[] = [
    [106.8, -6.21],
    [106.81, -6.21],
    [106.81, -6.2],
    [106.8, -6.2],
    [106.8, -6.21],
  ];
  it('jarak ke garis tepi terdekat', () => {
    // 0,0003° bujur di -6,205 ≈ 33,2 m dari garis barat.
    expect(distanceToRingMeters([106.8003, -6.205], area)).toBeCloseTo(33.2, 0);
  });
  it('titik di luar juga dihitung jaraknya', () => {
    expect(distanceToRingMeters([106.805, -6.1991], area)).toBeCloseTo(100, -1);
  });
  it('titik tepat di garis = 0', () => {
    expect(distanceToRingMeters([106.8, -6.205], area)).toBeCloseTo(0, 5);
  });
});
