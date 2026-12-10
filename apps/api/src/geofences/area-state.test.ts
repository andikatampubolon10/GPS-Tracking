import { ringBBox, type Position } from '@gps/shared';
import { describe, expect, it } from 'vitest';
import { type AreaState, areaStatus, type CachedArea, type TrackPoint, trackAreas } from './area-state';

const ring = (x0: number, y0: number, x1: number, y1: number): Position[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
  [x0, y0],
];
const area = (id: string, name: string, r: Position[]): CachedArea => ({ id, name, ring: r, bbox: ringBBox(r) });

const gudang = area('a', 'Gudang', ring(106.8, -6.21, 106.81, -6.2));
const toko = area('b', 'Toko', ring(106.805, -6.21, 106.82, -6.2));

const IN = { lat: -6.205, lng: 106.802 };
const OUT = { lat: -6.3, lng: 106.9 };
const BOTH = { lat: -6.205, lng: 106.807 };

let t = 1_000_000;
// Akurasi 30 m: di atas batas aturan cepat, jadi tetap butuh 2 titik.
const pt = (pos: { lat: number; lng: number }, accuracy = 30): TrackPoint => ({ ...pos, accuracy, at: (t += 5_000) });

function run(points: TrackPoint[], states = new Map<string, AreaState>(), lastTs = 0, areas = [gudang]) {
  return trackAreas({ areas, states, lastTs, points });
}

describe('trackAreas', () => {
  it('satu titik di dalam belum mengubah status', () => {
    const r = run([pt(IN)]);
    expect(r.transitions).toEqual([]);
    expect(r.states.get('a')).toMatchObject({ inside: false, streak: 1 });
  });

  it('dua titik berturut-turut di dalam = masuk, memakai waktu titik pertama', () => {
    const first = pt(IN);
    const r = run([first, pt(IN)]);
    expect(r.transitions).toEqual([{ geofenceId: 'a', areaName: 'Gudang', type: 'enter', at: first.at, lat: IN.lat, lng: IN.lng }]);
    expect(r.states.get('a')).toMatchObject({ inside: true, streak: 0, changedAt: first.at });
  });

  it('titik yang melompat keluar sekali tidak memicu keluar', () => {
    const entered = run([pt(IN), pt(IN)]);
    const r = run([pt(OUT), pt(IN), pt(IN)], entered.states, entered.lastTs);
    expect(r.transitions).toEqual([]);
    expect(r.states.get('a')).toMatchObject({ inside: true, streak: 0 });
  });

  it('dua titik di luar = keluar', () => {
    const entered = run([pt(IN), pt(IN)]);
    const r = run([pt(OUT), pt(OUT)], entered.states, entered.lastTs);
    expect(r.transitions.map((x) => x.type)).toEqual(['exit']);
    expect(r.states.get('a')).toMatchObject({ inside: false });
  });

  it('titik berakurasi buruk diabaikan', () => {
    const r = run([pt(IN, 80), pt(IN, 80)]);
    expect(r.transitions).toEqual([]);
    expect(r.states.size).toBe(0);
  });

  it('titik lebih lama dari yang sudah diproses diabaikan', () => {
    const a = pt(IN);
    const b = pt(IN);
    const r = run([b], new Map(), a.at + 10_000);
    expect(r.states.size).toBe(0);
    expect(r.lastTs).toBe(a.at + 10_000);
  });

  it('titik dalam batch diproses urut waktu', () => {
    const a = pt(IN);
    const b = pt(IN);
    const r = run([b, a]);
    expect(r.transitions[0]?.at).toBe(a.at);
  });

  it('kurir di luar semua area tidak menyimpan status', () => {
    const r = run([pt(OUT), pt(OUT)]);
    expect(r.states.size).toBe(0);
    expect(r.changed.size).toBe(0);
  });
});

describe('aturan 1 titik (jelas di dalam/di luar)', () => {
  it('titik akurat di tengah area langsung masuk', () => {
    const p = pt(IN, 5);
    const r = run([p]);
    expect(r.transitions).toEqual([{ geofenceId: 'a', areaName: 'Gudang', type: 'enter', at: p.at, lat: IN.lat, lng: IN.lng }]);
  });

  it('titik akurat tapi dekat garis tepi tetap menunggu titik kedua', () => {
    // ±5,5 m di dalam garis barat (106.8): di bawah batas minimum 10 m.
    const nearEdge = { lat: -6.205, lng: 106.80005 };
    const r1 = run([pt(nearEdge, 3)]);
    expect(r1.transitions).toEqual([]);
    const r2 = run([pt(nearEdge, 3)], r1.states, r1.lastTs);
    expect(r2.transitions.map((x) => x.type)).toEqual(['enter']);
  });

  it('jarak ke tepi harus lebih dari 2x akurasi', () => {
    // ±33 m dari garis barat; akurasi 18 m butuh > 36 m.
    const p = { lat: -6.205, lng: 106.8003 };
    expect(run([pt(p, 18)]).transitions).toEqual([]);
    expect(run([pt(p, 15)]).transitions.map((x) => x.type)).toEqual(['enter']);
  });

  it('titik akurat jauh di luar area langsung keluar', () => {
    const entered = run([pt(IN), pt(IN)]);
    const r = run([pt(OUT, 8)], entered.states, entered.lastTs);
    expect(r.transitions.map((x) => x.type)).toEqual(['exit']);
  });
});

describe('areaStatus', () => {
  const areas = new Map([gudang, toko].map((a) => [a.id, a]));

  it('area tumpang tindih: menampilkan yang terakhir dimasuki', () => {
    const r1 = run([pt(IN), pt(IN)], new Map(), 0, [gudang, toko]);
    const r2 = run([pt(BOTH), pt(BOTH)], r1.states, r1.lastTs, [gudang, toko]);
    expect(areaStatus(r2.states, areas)).toMatchObject({ geofenceId: 'b', type: 'enter', areaName: 'Toko' });
  });

  it('keluar dari satu area tapi masih di area lain: tetap "sudah sampai" di area lain', () => {
    const r1 = run([pt(IN), pt(IN)], new Map(), 0, [gudang, toko]);
    const r2 = run([pt(BOTH), pt(BOTH)], r1.states, r1.lastTs, [gudang, toko]);
    const onlyToko = { lat: -6.205, lng: 106.815 };
    const r3 = run([pt(onlyToko), pt(onlyToko)], r2.states, r2.lastTs, [gudang, toko]);
    expect(r3.transitions.map((x) => `${x.type}:${x.geofenceId}`)).toEqual(['exit:a']);
    expect(areaStatus(r3.states, areas)).toMatchObject({ geofenceId: 'b', type: 'enter' });
  });

  it('di luar semua area: menampilkan area yang terakhir ditinggalkan', () => {
    const r1 = run([pt(IN), pt(IN)]);
    const r2 = run([pt(OUT), pt(OUT)], r1.states, r1.lastTs);
    expect(areaStatus(r2.states, areas)).toMatchObject({ geofenceId: 'a', type: 'exit', areaName: 'Gudang' });
  });

  it('area yang sudah dihapus tidak ditampilkan', () => {
    const r1 = run([pt(IN), pt(IN)]);
    expect(areaStatus(r1.states, new Map())).toBeNull();
  });
});
