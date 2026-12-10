'use client';

import type { Geofence, GeofenceEventsResponse, LiveCourier } from '@gps/shared';
import { LogIn, LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { useSession } from '@/components/session-provider';
import { formatTime, localDateString } from '@/lib/format';

/** Riwayat masuk/keluar area per kurir atau per area, difilter tanggal (A-11). */
export function AreaEvents({
  geofences,
  couriers,
  refreshKey,
}: {
  geofences: Geofence[];
  couriers: LiveCourier[];
  /** Bertambah tiap ada event masuk/keluar baru; daftar hari ini dimuat ulang. */
  refreshKey: number;
}) {
  const { api } = useSession();
  const [date, setDate] = useState(() => localDateString());
  const [courierId, setCourierId] = useState('');
  const [geofenceId, setGeofenceId] = useState('');
  const [result, setResult] = useState<{ key: string; data: GeofenceEventsResponse | null; error: string | null } | null>(null);

  const isToday = date === localDateString();
  const key = `${date}|${courierId}|${geofenceId}|${isToday ? refreshKey : 0}`;

  useEffect(() => {
    if (!date) return;
    const controller = new AbortController();
    const from = new Date(`${date}T00:00:00`);
    const to = new Date(from);
    to.setDate(to.getDate() + 1);
    api<GeofenceEventsResponse>('geofence-events', {
      query: {
        from: from.toISOString(),
        to: to.toISOString(),
        courierId: courierId || undefined,
        geofenceId: geofenceId || undefined,
      },
      signal: controller.signal,
    }).then(
      (data) => setResult({ key, data, error: null }),
      (err: unknown) => {
        if (controller.signal.aborted) return;
        setResult({ key, data: null, error: err instanceof Error ? err.message : 'Gagal memuat riwayat' });
      },
    );
    return () => controller.abort();
  }, [api, key, date, courierId, geofenceId]);

  const loading = result?.key !== key;
  const events = loading ? [] : (result?.data?.events ?? []);
  const sortedCouriers = [...couriers].sort((a, b) => a.name.localeCompare(b.name, 'id'));

  return (
    <div className="mx-auto w-full max-w-5xl flex-1 space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-lg font-semibold">Riwayat masuk/keluar area</h1>
        <p className="text-sm text-muted-foreground">
          Dicatat otomatis saat GPS kurir masuk atau keluar area. Waktu adalah saat titik GPS diambil di HP.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="ev-date">Tanggal</Label>
          <Input id="ev-date" type="date" value={date} max={localDateString()} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ev-courier">Kurir</Label>
          <NativeSelect id="ev-courier" value={courierId} onChange={(e) => setCourierId(e.target.value)}>
            <option value="">Semua kurir</option>
            {sortedCouriers.map((c) => (
              <option key={c.courierId} value={c.courierId}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ev-area">Area</Label>
          <NativeSelect id="ev-area" value={geofenceId} onChange={(e) => setGeofenceId(e.target.value)}>
            <option value="">Semua area</option>
            {geofences.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
                {g.isActive ? '' : ' (nonaktif)'}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>

      {result?.error && (
        <Alert variant="destructive">
          <AlertDescription>{result.error}</AlertDescription>
        </Alert>
      )}
      {result?.data?.truncated && (
        <Alert>
          <AlertDescription>Hanya 1.000 kejadian terbaru yang ditampilkan. Persempit filter kurir atau area.</AlertDescription>
        </Alert>
      )}

      <div className="overflow-x-auto rounded-xl ring-1 ring-foreground/10">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Waktu</th>
              <th className="px-3 py-2 font-medium">Kurir</th>
              <th className="px-3 py-2 font-medium">Area</th>
              <th className="px-3 py-2 font-medium">Kejadian</th>
              <th className="px-3 py-2 font-medium">Koordinat</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                  Memuat…
                </td>
              </tr>
            )}
            {!loading && !result?.error && events.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                  Tidak ada kurir yang masuk atau keluar area pada tanggal ini.
                </td>
              </tr>
            )}
            {events.map((e) => (
              <tr key={e.id} className="border-t">
                <td className="px-3 py-2 whitespace-nowrap tabular-nums">{formatTime(e.occurredAt)}</td>
                <td className="px-3 py-2">{e.courierName}</td>
                <td className="px-3 py-2">{e.geofenceName}</td>
                <td className="px-3 py-2">
                  {e.type === 'enter' ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                      <LogIn className="size-3" /> Sampai
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                      <LogOut className="size-3" /> Meninggalkan
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 font-mono text-xs whitespace-nowrap">
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${e.lat}&mlon=${e.lng}#map=18/${e.lat}/${e.lng}`}
                    target="_blank"
                    rel="noreferrer"
                    className="underline-offset-2 hover:underline"
                  >
                    {e.lat.toFixed(5)}, {e.lng.toFixed(5)}
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
