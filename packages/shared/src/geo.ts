const EARTH_RADIUS_M = 6_371_008.8;

export interface LatLng {
  lat: number;
  lng: number;
}

/** Jarak great-circle (haversine) dalam meter. */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLng = (b.lng - a.lng) * toRad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Titik [lng, lat] seperti di GeoJSON. */
export type Position = [number, number];

/** Kotak pembatas [minLng, minLat, maxLng, maxLat]. */
export type BBox = [number, number, number, number];

export function ringBBox(ring: Position[]): BBox {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of ring) {
    if (lng < minLng) minLng = lng;
    if (lat < minLat) minLat = lat;
    if (lng > maxLng) maxLng = lng;
    if (lat > maxLat) maxLat = lat;
  }
  return [minLng, minLat, maxLng, maxLat];
}

/**
 * Apakah titik berada di dalam ring poligon (ray casting). Ring boleh tertutup
 * (titik terakhir = titik pertama) atau tidak. Titik tepat di garis tepi bisa
 * dihitung di dalam atau di luar; deteksi masuk area menangani ini dengan syarat
 * dua titik berturut-turut.
 */
export function pointInRing(point: Position, ring: Position[], bbox?: BBox): boolean {
  const [x, y] = point;
  if (bbox && (x < bbox[0] || y < bbox[1] || x > bbox[2] || y > bbox[3])) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Titik sudut unik sebuah ring tertutup (tanpa titik penutup). */
export function openRing(ring: Position[]): Position[] {
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (ring.length > 1 && first && last && first[0] === last[0] && first[1] === last[1]) return ring.slice(0, -1);
  return ring;
}

/**
 * Apakah garis-garis ring poligon saling memotong (A-02). Ring dianggap tertutup.
 * Sisi yang bersebelahan boleh berbagi titik sudut; sisi lain tidak boleh bersentuhan.
 */
export function ringSelfIntersects(ring: Position[]): boolean {
  const pts = openRing(ring);
  const n = pts.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) {
    const a1 = pts[i]!;
    const a2 = pts[(i + 1) % n]!;
    for (let j = i + 1; j < n; j++) {
      // Lewati sisi yang bersebelahan (berbagi satu titik sudut).
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (segmentsIntersect(a1, a2, pts[j]!, pts[(j + 1) % n]!)) return true;
    }
  }
  return false;
}

function orientation(p: Position, q: Position, r: Position): number {
  const v = (q[1] - p[1]) * (r[0] - q[0]) - (q[0] - p[0]) * (r[1] - q[1]);
  return Math.abs(v) < 1e-18 ? 0 : v > 0 ? 1 : 2;
}

function onSegment(p: Position, q: Position, r: Position): boolean {
  return (
    q[0] <= Math.max(p[0], r[0]) && q[0] >= Math.min(p[0], r[0]) && q[1] <= Math.max(p[1], r[1]) && q[1] >= Math.min(p[1], r[1])
  );
}

function segmentsIntersect(p1: Position, q1: Position, p2: Position, q2: Position): boolean {
  const o1 = orientation(p1, q1, p2);
  const o2 = orientation(p1, q1, q2);
  const o3 = orientation(p2, q2, p1);
  const o4 = orientation(p2, q2, q1);
  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSegment(p1, p2, q1)) return true;
  if (o2 === 0 && onSegment(p1, q2, q1)) return true;
  if (o3 === 0 && onSegment(p2, p1, q2)) return true;
  if (o4 === 0 && onSegment(p2, q1, q2)) return true;
  return false;
}

/**
 * Jarak terpendek (meter) dari titik ke garis tepi ring poligon. Memakai proyeksi
 * equirectangular di sekitar titik; cukup akurat untuk area berukuran beberapa kilometer.
 */
export function distanceToRingMeters(point: Position, ring: Position[]): number {
  const toRad = Math.PI / 180;
  const kx = Math.cos(point[1] * toRad) * toRad * EARTH_RADIUS_M;
  const ky = toRad * EARTH_RADIUS_M;
  const project = (p: Position): [number, number] => [(p[0] - point[0]) * kx, (p[1] - point[1]) * ky];
  let min = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = project(ring[j]!);
    const [bx, by] = project(ring[i]!);
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    // Titik ada di (0, 0) setelah proyeksi.
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < min) min = d;
  }
  return min;
}
