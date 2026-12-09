import { TRACKING } from '@gps/shared';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { LOCATION_TASK } from './constants';
import { readPermissions, hasRequiredPermissions } from './permissions';
import * as queue from './queue';
import { flushQueue } from './uploader';

export async function isTracking(): Promise<boolean> {
  if (!(await TaskManager.isTaskRegisteredAsync(LOCATION_TASK))) return false;
  return Location.hasStartedLocationUpdatesAsync(LOCATION_TASK);
}

/**
 * Mulai tracking (M-03, M-04). Harus dipanggil saat aplikasi di foreground.
 * Task terdaftar di sistem, sehingga tetap berjalan setelah aplikasi ditutup dan
 * dipulihkan otomatis oleh expo-task-manager setelah HP restart (BOOT_COMPLETED).
 *
 * GPS diminta tiap 5 detik tanpa jarak minimum agar heartbeat saat diam tetap ada;
 * pemilahan bergerak/diam dilakukan di task (lihat sampling.ts).
 */
export async function startTracking(): Promise<void> {
  if (!hasRequiredPermissions(await readPermissions())) {
    throw new Error('Izin lokasi "Izinkan sepanjang waktu" belum diberikan');
  }
  if (await isTracking()) return;

  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    accuracy: Location.Accuracy.High,
    timeInterval: TRACKING.movingIntervalMs,
    distanceInterval: 0,
    mayShowUserSettingsDialog: true,
    foregroundService: {
      notificationTitle: 'Tracking aktif',
      notificationBody: 'Lokasi Anda dikirim ke kantor. Logout untuk menghentikan.',
      notificationColor: '#0F766E',
      killServiceOnDestroy: false,
    },
  });
  await queue.setValues({ trackingStartedAt: Date.now() });
}

/** Hentikan tracking saat logout: kirim sisa antrian bila bisa, lalu hapus data lokal. */
export async function stopTracking(): Promise<void> {
  if (await TaskManager.isTaskRegisteredAsync(LOCATION_TASK)) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK).catch(() => {});
  }
  await flushQueue().catch(() => {});
  await queue.clearAll();
}
