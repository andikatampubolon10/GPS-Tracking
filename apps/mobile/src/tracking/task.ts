/**
 * Task lokasi background. Wajib di-import di global scope saat aplikasi start (lihat index.ts),
 * karena Android bisa menjalankan task ini di JS context headless: setelah aplikasi ditutup
 * atau setelah HP restart, tanpa UI.
 */
import { type KeptSample, type LocationPoint, shouldKeep } from '@gps/shared';
import * as Battery from 'expo-battery';
import type { LocationObject } from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { LOCATION_TASK } from './constants';
import * as queue from './queue';
import { flushQueue } from './uploader';

TaskManager.defineTask<{ locations: LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    await queue.setValues({ lastError: 'location', lastErrorAt: Date.now() }).catch(() => {});
    return;
  }
  try {
    await handleLocations(data?.locations ?? []);
  } catch (err) {
    console.warn('[tracking] gagal memproses lokasi', err);
  }
});

async function handleLocations(locations: LocationObject[]): Promise<void> {
  if (locations.length > 0) {
    const battery = await readBattery();
    let last = await queue.getValue<KeptSample>('lastKept');
    const kept: LocationPoint[] = [];

    for (const loc of [...locations].sort((a, b) => a.timestamp - b.timestamp)) {
      const accuracy = loc.coords.accuracy;
      if (accuracy === null || accuracy < 0) continue;
      const speed = validNumber(loc.coords.speed);
      const sample = { lat: loc.coords.latitude, lng: loc.coords.longitude, accuracy, speed, time: loc.timestamp };
      if (!shouldKeep(sample, last)) continue;

      kept.push(toPoint(loc, accuracy, speed, battery));
      last = { lat: sample.lat, lng: sample.lng, time: sample.time };
    }

    await queue.enqueue(kept);
    await queue.setValues({
      lastFixAt: locations[locations.length - 1]!.timestamp,
      ...(last && { lastKept: last }),
    });
  }

  // Dipanggil tiap update lokasi (~5 detik), sehingga antrian terkirim per batch tiap ~5 detik (M-06).
  await flushQueue();
}

function toPoint(loc: LocationObject, accuracy: number, speed: number | null, battery: number | null): LocationPoint {
  const heading = validNumber(loc.coords.heading);
  return {
    lat: loc.coords.latitude,
    lng: loc.coords.longitude,
    accuracy,
    speed,
    heading: heading === null ? null : heading % 360,
    battery,
    recordedAt: new Date(loc.timestamp).toISOString(),
    isMock: loc.mocked === true,
  };
}

/** null untuk nilai yang tidak tersedia (Android memakai -1 atau null). */
function validNumber(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

async function readBattery(): Promise<number | null> {
  try {
    const level = await Battery.getBatteryLevelAsync();
    return level >= 0 ? Math.round(level * 100) : null;
  } catch {
    return null;
  }
}
