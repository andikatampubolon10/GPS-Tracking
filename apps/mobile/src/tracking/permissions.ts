import * as Application from 'expo-application';
import * as Battery from 'expo-battery';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Location from 'expo-location';
import { PermissionsAndroid, Platform } from 'react-native';

/** Status izin yang dibutuhkan tracking 24 jam (M-02). */
export interface PermissionState {
  foregroundLocation: boolean;
  backgroundLocation: boolean;
  notifications: boolean;
  batteryUnrestricted: boolean;
}

/** Tanpa dua izin lokasi ini tracking background tidak bisa berjalan sama sekali. */
export function hasRequiredPermissions(p: PermissionState): boolean {
  return p.foregroundLocation && p.backgroundLocation;
}

export function isFullySetUp(p: PermissionState): boolean {
  return hasRequiredPermissions(p) && p.notifications && p.batteryUnrestricted;
}

const needsNotificationPermission = Platform.OS === 'android' && Number(Platform.Version) >= 33;

export async function readPermissions(): Promise<PermissionState> {
  const [fg, bg, notifications, batteryOptimized] = await Promise.all([
    Location.getForegroundPermissionsAsync(),
    Location.getBackgroundPermissionsAsync(),
    needsNotificationPermission
      ? PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)
      : Promise.resolve(true),
    Battery.isBatteryOptimizationEnabledAsync().catch(() => false),
  ]);
  return {
    foregroundLocation: fg.granted,
    backgroundLocation: bg.granted,
    notifications,
    batteryUnrestricted: !batteryOptimized,
  };
}

export async function requestForegroundLocation(): Promise<void> {
  await Location.requestForegroundPermissionsAsync();
}

/** Android 11+ membuka halaman pengaturan; kurir harus memilih "Izinkan sepanjang waktu". */
export async function requestBackgroundLocation(): Promise<void> {
  await Location.requestBackgroundPermissionsAsync();
}

/** Android 13+: tanpa izin ini notifikasi "Tracking aktif" tidak tampil di panel notifikasi. */
export async function requestNotifications(): Promise<void> {
  if (needsNotificationPermission) {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  }
}

/** Minta pengecualian optimasi baterai; bila ditolak sistem, buka daftar pengaturannya. */
export async function requestBatteryUnrestricted(): Promise<void> {
  try {
    await IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, {
      data: `package:${Application.applicationId}`,
    });
  } catch {
    await IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
  }
}

/** Halaman info aplikasi: tempat pengaturan autostart/baterai khusus merek HP. */
export async function openAppSettings(): Promise<void> {
  await IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.APPLICATION_DETAILS_SETTINGS, {
    data: `package:${Application.applicationId}`,
  });
}
