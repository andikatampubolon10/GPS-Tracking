'use client';

import {
  type CourierAreaEvent,
  type CourierStatusEvent,
  type GeofenceChangedEvent,
  type LiveCourier,
  type LocationUpdateEvent,
  OFFLINE_AFTER_MS,
  SOCKET,
} from '@gps/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { useSession } from '@/components/session-provider';

export type ConnectionState = 'connecting' | 'live' | 'reconnecting';

/** Periksa ulang status offline dan perbarui teks "x menit lalu" tiap interval ini. */
const TICK_MS = 15_000;

/**
 * Daftar kurir live untuk dashboard: snapshot awal dari GET /couriers/live, lalu
 * diperbarui lewat Socket.IO (location:update, courier:status, courier:area). Setelah tersambung
 * ulang, snapshot diambil lagi agar tidak ada event yang terlewat.
 */
export interface LiveCourierHandlers {
  onLocation?: (e: LocationUpdateEvent) => void;
  /** Kurir masuk/keluar area (Fase 2). */
  onArea?: (e: CourierAreaEvent) => void;
  /** Area dibuat/diubah/dihapus oleh admin mana pun. */
  onGeofenceChanged?: (e: GeofenceChangedEvent) => void;
}

export function useLiveCouriers(handlers: LiveCourierHandlers = {}) {
  const { session, api, getAccessToken } = useSession();
  const [couriers, setCouriers] = useState<Map<string, LiveCourier>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connection, setConnection] = useState<ConnectionState>('connecting');
  const [now, setNow] = useState(() => Date.now());
  const handlersRef = useRef(handlers);
  const couriersRef = useRef(couriers);

  useEffect(() => {
    handlersRef.current = handlers;
  });
  useEffect(() => {
    couriersRef.current = couriers;
  }, [couriers]);

  const loadSnapshot = useCallback(
    () =>
      api<LiveCourier[]>('couriers/live').then(
        (list) => {
          setCouriers(new Map(list.map((c) => [c.courierId, c])));
          setError(null);
          setLoading(false);
        },
        (err: unknown) => {
          setError(err instanceof Error ? err.message : 'Gagal memuat kurir');
          setLoading(false);
        },
      ),
    [api],
  );

  // Snapshot awal; setelah itu diperbarui oleh event socket.
  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  useEffect(() => {
    let connectedBefore = false;
    const socket = io(`${session.apiUrl.replace(/\/$/, '')}${SOCKET.namespace}`, {
      auth: (cb) => {
        getAccessToken().then(
          (token) => cb({ token }),
          () => cb({}),
        );
      },
      transports: ['websocket', 'polling'],
    });

    socket.on('connect', () => {
      setConnection('live');
      if (connectedBefore) void loadSnapshot();
      connectedBefore = true;
    });
    socket.on('disconnect', (reason) => {
      setConnection('reconnecting');
      // Server memutus saat access token kedaluwarsa: sambung lagi dengan token baru.
      if (reason === 'io server disconnect') socket.connect();
    });
    socket.on('connect_error', () => setConnection('reconnecting'));

    socket.on(SOCKET.events.locationUpdate, (e: LocationUpdateEvent) => {
      const { courierId, ...position } = e;
      // Kurir baru dibuat setelah dashboard dibuka.
      if (!couriersRef.current.has(courierId)) {
        void loadSnapshot();
        return;
      }
      setCouriers((prev) => {
        const cur = prev.get(courierId);
        if (!cur) return prev;
        if (cur.position && Date.parse(cur.position.recordedAt) >= Date.parse(position.recordedAt)) return prev;
        const next = new Map(prev);
        next.set(courierId, { ...cur, position, online: true, lastSeenAt: new Date().toISOString() });
        return next;
      });
      handlersRef.current.onLocation?.(e);
    });

    socket.on(SOCKET.events.courierStatus, (e: CourierStatusEvent) => {
      setCouriers((prev) => {
        const cur = prev.get(e.courierId);
        if (!cur) return prev;
        const next = new Map(prev);
        next.set(e.courierId, { ...cur, online: e.status === 'online', lastSeenAt: e.lastSeenAt });
        return next;
      });
    });

    socket.on(SOCKET.events.courierArea, (e: CourierAreaEvent) => {
      setCouriers((prev) => {
        const cur = prev.get(e.courierId);
        if (!cur) return prev;
        const next = new Map(prev);
        next.set(e.courierId, { ...cur, areaStatus: e.status });
        return next;
      });
      handlersRef.current.onArea?.(e);
    });

    socket.on(SOCKET.events.geofenceChanged, (e: GeofenceChangedEvent) => {
      // Nama area atau status kurir bisa berubah (area diganti nama, dinonaktifkan, dihapus).
      void loadSnapshot();
      handlersRef.current.onGeofenceChanged?.(e);
    });

    return () => {
      socket.close();
    };
  }, [session.apiUrl, getAccessToken, loadSnapshot]);

  // Cadangan di sisi browser bila event offline terlewat, sekaligus memperbarui waktu relatif.
  useEffect(() => {
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      setCouriers((prev) => {
        let changed = false;
        const next = new Map(prev);
        for (const [id, c] of prev) {
          if (c.online && c.lastSeenAt && t - Date.parse(c.lastSeenAt) > OFFLINE_AFTER_MS + TICK_MS) {
            next.set(id, { ...c, online: false });
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, TICK_MS);
    return () => clearInterval(id);
  }, []);

  return { couriers, loading, error, connection, now, reload: loadSnapshot };
}
