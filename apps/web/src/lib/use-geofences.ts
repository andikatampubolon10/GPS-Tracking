'use client';

import type { Geofence } from '@gps/shared';
import { useCallback, useEffect, useState } from 'react';
import { useSession } from '@/components/session-provider';

/** Daftar area dari GET /geofences; panggil `reload` saat ada event geofence:changed. */
export function useGeofences() {
  const { api } = useSession();
  const [geofences, setGeofences] = useState<Geofence[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(
    () =>
      api<Geofence[]>('geofences').then(
        (list) => {
          setGeofences(list);
          setError(null);
          setLoading(false);
        },
        (err: unknown) => {
          setError(err instanceof Error ? err.message : 'Gagal memuat area');
          setLoading(false);
        },
      ),
    [api],
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  return { geofences, loading, error, reload };
}
