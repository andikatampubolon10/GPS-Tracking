import { TRACKING } from './constants';
import { distanceMeters } from './geo';

export interface Sample {
  lat: number;
  lng: number;
  accuracy: number;
  speed: number | null;
  time: number;
}

export interface KeptSample {
  lat: number;
  lng: number;
  time: number;
}

/** Toleransi agar titik yang datang sedikit lebih cepat dari 5 detik tidak dianggap berlebih. */
const MIN_GAP_MS = TRACKING.movingIntervalMs - 1_000;

/**
 * Logika hemat data (M-05): saat bergerak simpan titik tiap ~5 detik, saat diam cukup
 * heartbeat tiap 60 detik. Bergerak = kecepatan GPS di atas ambang, atau sudah berpindah
 * lebih jauh dari jarak minimum dan radius akurasinya dari titik terakhir yang disimpan.
 */
export function shouldKeep(sample: Sample, last: KeptSample | null): boolean {
  if (!last) return true;
  const elapsed = sample.time - last.time;
  if (elapsed < 0) return false;
  if (elapsed >= TRACKING.stationaryHeartbeatMs) return true;
  if (elapsed < MIN_GAP_MS) return false;

  const moved = distanceMeters(last, sample);
  const fast = sample.speed !== null && sample.speed >= TRACKING.stationarySpeedMps;
  return fast || moved >= Math.max(TRACKING.distanceIntervalM, sample.accuracy);
}
