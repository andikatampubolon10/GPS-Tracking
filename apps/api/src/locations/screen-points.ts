import { distanceMeters, LOCATION_RULES, type LocationPoint, type RejectReason } from '@gps/shared';

export interface ReferencePoint {
  lat: number;
  lng: number;
  accuracy: number;
  recordedAtMs: number;
}

export interface ScreenedPoint {
  index: number;
  point: LocationPoint;
  recordedAtMs: number;
}

export interface ScreenResult {
  /** Titik yang lolos, urut berdasarkan recordedAt. */
  accepted: ScreenedPoint[];
  rejected: { index: number; reason: RejectReason }[];
}

/**
 * Membuang titik yang tidak masuk akal (B-01): timestamp di masa depan atau terlalu lama,
 * akurasi sangat buruk, dan lompatan yang butuh kecepatan tidak wajar (drift GPS).
 *
 * Kecepatan antar titik dihitung terhadap titik terakhir yang diterima, dikurangi radius
 * akurasi kedua titik, agar titik yang wajar tetapi kurang akurat tidak ikut terbuang.
 */
export function screenPoints(
  points: LocationPoint[],
  opts: { now: number; previous?: ReferencePoint | null },
): ScreenResult {
  const accepted: ScreenedPoint[] = [];
  const rejected: ScreenResult['rejected'] = [];

  const ordered = points
    .map((point, index) => ({ index, point, recordedAtMs: Date.parse(point.recordedAt) }))
    .sort((a, b) => a.recordedAtMs - b.recordedAtMs);

  let ref: ReferencePoint | null = opts.previous ?? null;

  for (const item of ordered) {
    const { point, recordedAtMs } = item;
    const reason = rejectReason(point, recordedAtMs, opts.now, ref);
    if (reason) {
      rejected.push({ index: item.index, reason });
      continue;
    }
    accepted.push(item);
    if (!ref || recordedAtMs > ref.recordedAtMs) {
      ref = { lat: point.lat, lng: point.lng, accuracy: point.accuracy, recordedAtMs };
    }
  }

  rejected.sort((a, b) => a.index - b.index);
  return { accepted, rejected };
}

function rejectReason(
  point: LocationPoint,
  recordedAtMs: number,
  now: number,
  ref: ReferencePoint | null,
): RejectReason | null {
  if (recordedAtMs > now + LOCATION_RULES.maxFutureSkewMs) return 'future_timestamp';
  if (recordedAtMs < now - LOCATION_RULES.maxAgeMs) return 'too_old';
  if (point.accuracy > LOCATION_RULES.maxStoredAccuracyM) return 'low_accuracy';
  if (point.speed !== null && point.speed > LOCATION_RULES.maxPlausibleSpeedMps) return 'implausible_speed';

  // Hanya bandingkan dengan titik yang lebih lama; titik antrian yang datang terlambat dilewati.
  if (ref && recordedAtMs > ref.recordedAtMs) {
    const seconds = (recordedAtMs - ref.recordedAtMs) / 1000;
    const meters = Math.max(0, distanceMeters(ref, point) - ref.accuracy - point.accuracy);
    if (meters / seconds > LOCATION_RULES.maxPlausibleSpeedMps) return 'implausible_speed';
  }
  return null;
}
