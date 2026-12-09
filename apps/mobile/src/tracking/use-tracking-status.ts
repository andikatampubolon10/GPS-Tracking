import * as Location from 'expo-location';
import * as Network from 'expo-network';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { isTracking } from './control';
import { type PermissionState, readPermissions } from './permissions';
import * as queue from './queue';

export interface TrackingStatus {
  tracking: boolean;
  gpsEnabled: boolean;
  online: boolean;
  queued: number;
  lastFixAt: number | null;
  lastSentAt: number | null;
  lastError: string | null;
  permissions: PermissionState;
}

export async function readTrackingStatus(): Promise<TrackingStatus> {
  const [tracking, gpsEnabled, network, queued, lastFixAt, lastSentAt, lastError, permissions] = await Promise.all([
    isTracking(),
    Location.hasServicesEnabledAsync(),
    Network.getNetworkStateAsync(),
    queue.count(),
    queue.getValue<number>('lastFixAt'),
    queue.getValue<number>('lastSentAt'),
    queue.getValue<string>('lastError'),
    readPermissions(),
  ]);
  return {
    tracking,
    gpsEnabled,
    online: network.isConnected === true && network.isInternetReachable !== false,
    queued,
    lastFixAt,
    lastSentAt,
    lastError,
    permissions,
  };
}

/** Status tracking untuk indikator di layar (M-07); diperbarui berkala dan saat aplikasi kembali aktif. */
export function useTrackingStatus(intervalMs = 3_000) {
  const [status, setStatus] = useState<TrackingStatus | null>(null);

  const refresh = useCallback(async () => {
    try {
      setStatus(await readTrackingStatus());
    } catch (err) {
      console.warn('[tracking] gagal membaca status', err);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), intervalMs);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void refresh());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [refresh, intervalMs]);

  return { status, refresh };
}
