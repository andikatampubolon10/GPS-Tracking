'use client';

import { distanceMeters, type HistoryPoint, type HistoryResponse, type User } from '@gps/shared';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CourierMarker } from '@/components/map/courier-marker';
import { removeLayer, setLine, useMapLibre } from '@/components/map/use-maplibre';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { useSession } from '@/components/session-provider';
import { formatDistance, formatDuration, formatSpeed, formatTime, localDateString } from '@/lib/format';

const SPEEDS = [10, 30, 60, 120, 300] as const;
/** Celah lebih dari ini tidak diinterpolasi: marker diam di titik terakhir (HP mati/tanpa sinyal). */
const MAX_INTERPOLATE_GAP_MS = 2 * 60_000;

interface Track {
  points: HistoryPoint[];
  times: number[];
  truncated: boolean;
}

/** Riwayat rute per kurir per tanggal + playback dengan slider waktu (W-05). */
export function HistoryView() {
  const { api } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const courierId = params.get('courier') ?? '';
  const date = params.get('date') ?? localDateString();

  const [couriers, setCouriers] = useState<User[]>([]);
  const [listError, setListError] = useState<string | null>(null);
  /** Hasil terakhir, ditandai kunci kurir+tanggal; hasil kunci lain dianggap belum dimuat. */
  const [result, setResult] = useState<{ key: string; track?: Track; error?: string } | null>(null);
  const [cursor, setCursorState] = useState(0);
  const cursorRef = useRef(0);
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(60);

  const key = courierId ? `${courierId}|${date}` : '';
  const loaded = result?.key === key ? result : null;
  const track = loaded?.track ?? null;
  const loading = key !== '' && loaded === null;
  const error = loaded?.error ?? listError;
  const playing = playingKey === key && key !== '';
  const setPlaying = useCallback(
    (next: boolean | ((p: boolean) => boolean)) =>
      setPlayingKey((pk) => {
        const cur = pk === key;
        return (typeof next === 'function' ? next(cur) : next) ? key : null;
      }),
    [key],
  );

  const setCursor = useCallback((t: number) => {
    cursorRef.current = t;
    setCursorState(t);
  }, []);

  const setParams = useCallback(
    (next: { courier?: string; date?: string }) => {
      const sp = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(next)) {
        if (v) sp.set(k, v);
        else sp.delete(k);
      }
      router.replace(`${pathname}?${sp.toString()}`);
    },
    [params, pathname, router],
  );

  useEffect(() => {
    api<User[]>('users', { query: { role: 'courier' } })
      .then(setCouriers)
      .catch((err: Error) => setListError(err.message));
  }, [api]);

  useEffect(() => {
    if (!courierId) return;
    const requestKey = `${courierId}|${date}`;
    const controller = new AbortController();
    const [y, m, d] = date.split('-').map(Number);
    const from = new Date(y!, m! - 1, d!);
    const to = new Date(y!, m! - 1, d! + 1);
    api<HistoryResponse>(`couriers/${courierId}/history`, {
      query: { from: from.toISOString(), to: to.toISOString() },
      signal: controller.signal,
    })
      .then((res) => {
        const times = res.points.map((p) => Date.parse(p.recordedAt));
        setCursor(times[0] ?? 0);
        setResult({ key: requestKey, track: { points: res.points, times, truncated: res.truncated } });
      })
      .catch((err: Error) => {
        if (err.name !== 'AbortError') setResult({ key: requestKey, error: err.message });
      });
    return () => controller.abort();
  }, [api, courierId, date, setCursor]);

  const start = track?.times[0] ?? 0;
  const end = track?.times.at(-1) ?? 0;

  // Putar: waktu riwayat maju `speed` kali lebih cepat dari waktu nyata.
  useEffect(() => {
    if (!playing || !track) return;
    let frame = 0;
    let last = performance.now();
    const step = (t: number) => {
      const next = cursorRef.current + (t - last) * speed;
      last = t;
      if (next >= end) {
        setCursor(end);
        setPlaying(false);
        return;
      }
      setCursor(next);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, track, end, setCursor, setPlaying]);

  const index = useMemo(() => (track ? lastIndexAtOrBefore(track.times, cursor) : -1), [track, cursor]);
  const position = useMemo(() => (track && index >= 0 ? interpolate(track, index, cursor) : null), [track, index, cursor]);
  const stats = useMemo(() => (track ? summarize(track) : null), [track]);
  const current = track && index >= 0 ? track.points[index]! : null;

  return (
    <div className="grid flex-1 grid-cols-1 md:grid-cols-[340px_1fr]">
      <aside className="space-y-5 border-b p-4 md:border-r md:border-b-0">
        <div>
          <h2 className="text-sm font-medium">Riwayat rute</h2>
          <p className="mt-1 text-xs text-muted-foreground">Pilih kurir dan tanggal, lalu putar ulang perjalanannya.</p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="courier">Kurir</Label>
          <NativeSelect id="courier" value={courierId} onChange={(e) => setParams({ courier: e.target.value })}>
            <option value="">Pilih kurir…</option>
            {couriers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.isActive ? '' : ' (nonaktif)'}
              </option>
            ))}
          </NativeSelect>
        </div>

        <div className="space-y-2">
          <Label htmlFor="date">Tanggal</Label>
          <Input
            id="date"
            type="date"
            value={date}
            max={localDateString()}
            onChange={(e) => e.target.value && setParams({ date: e.target.value })}
          />
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {loading && <p className="text-sm text-muted-foreground">Memuat riwayat…</p>}
        {track && track.points.length === 0 && (
          <p className="text-sm text-muted-foreground">Tidak ada data lokasi pada tanggal ini.</p>
        )}
        {track?.truncated && (
          <p className="text-xs text-amber-700">Data terlalu banyak; hanya sebagian awal hari yang ditampilkan.</p>
        )}

        {stats && track && track.points.length > 0 && (
          <dl className="grid grid-cols-2 gap-3 rounded-xl p-3 text-xs ring-1 ring-foreground/10">
            <Stat label="Jarak tempuh" value={formatDistance(stats.distance)} />
            <Stat label="Durasi data" value={formatDuration(stats.duration)} />
            <Stat label="Mulai" value={formatTime(start)} />
            <Stat label="Selesai" value={formatTime(end)} />
            <Stat label="Kecepatan maks." value={formatSpeed(stats.maxSpeed)} />
            <Stat label="Jumlah titik" value={track.points.length.toLocaleString('id-ID')} />
          </dl>
        )}
      </aside>

      <section className="flex min-h-[60vh] flex-col md:min-h-0">
        <div className="relative flex-1">
          <PlaybackMap track={track} index={index} position={position} />
          {!courierId && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span className="rounded-lg bg-background/90 px-3 py-2 text-sm text-muted-foreground shadow">
                Pilih kurir untuk melihat riwayat
              </span>
            </div>
          )}
        </div>

        {track && track.points.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 border-t p-3">
            <Button
              size="icon"
              onClick={() => {
                if (cursor >= end) setCursor(start);
                setPlaying((p) => !p);
              }}
              aria-label={playing ? 'Jeda' : 'Putar'}
            >
              {playing ? <Pause /> : <Play />}
            </Button>
            <Button
              size="icon"
              variant="outline"
              onClick={() => {
                setPlaying(false);
                setCursor(start);
              }}
              aria-label="Ulang dari awal"
            >
              <RotateCcw />
            </Button>
            <input
              type="range"
              min={start}
              max={end}
              step={1000}
              value={cursor}
              onChange={(e) => setCursor(Number(e.target.value))}
              className="min-w-40 flex-1 accent-blue-600"
              aria-label="Waktu playback"
            />
            <span className="w-20 text-center font-mono text-sm tabular-nums">{formatTime(cursor)}</span>
            <NativeSelect
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value) as (typeof SPEEDS)[number])}
              className="w-24"
              aria-label="Kecepatan playback"
            >
              {SPEEDS.map((s) => (
                <option key={s} value={s}>
                  {s}×
                </option>
              ))}
            </NativeSelect>
            {current && (
              <span className="text-xs text-muted-foreground">
                {formatSpeed(current.speed)} · baterai {current.battery ?? '—'}%
              </span>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function PlaybackMap({
  track,
  index,
  position,
}: {
  track: Track | null;
  index: number;
  position: [number, number] | null;
}) {
  const container = useRef<HTMLDivElement>(null);
  const { map, lib, error } = useMapLibre(container);
  const marker = useRef<CourierMarker | null>(null);

  // Rute lengkap (abu-abu) dan arahkan peta ke seluruh rute.
  useEffect(() => {
    if (!map || !lib) return;
    marker.current?.remove();
    marker.current = null;
    removeLayer(map, 'played');
    const coords = track?.points.map((p) => [p.lng, p.lat] as [number, number]) ?? [];
    if (coords.length < 2) {
      removeLayer(map, 'route');
    } else {
      setLine(map, 'route', coords, { color: '#71717a', width: 4, opacity: 0.45 });
    }
    if (coords.length > 0) {
      const bounds = new lib.LngLatBounds(coords[0], coords[0]);
      for (const c of coords) bounds.extend(c);
      map.fitBounds(bounds, { padding: 60, maxZoom: 16, duration: 0 });
    }
  }, [map, lib, track]);

  // Bagian yang sudah dilalui (biru), diperbarui saat titik berganti.
  useEffect(() => {
    if (!map || !track || index < 1) {
      if (map) removeLayer(map, 'played');
      return;
    }
    const coords = track.points.slice(0, index + 1).map((p) => [p.lng, p.lat] as [number, number]);
    setLine(map, 'played', coords, { color: '#2563eb', width: 4 });
  }, [map, track, index]);

  useEffect(() => {
    if (!map || !lib || !position) return;
    if (!marker.current) {
      marker.current = new CourierMarker(lib, map, position, 'Posisi');
      marker.current.update({ tone: 'playback', selected: true });
    } else {
      marker.current.moveTo(position, false);
    }
  }, [map, lib, position]);

  useEffect(() => () => marker.current?.remove(), []);

  return (
    <>
      {/* maplibre memberi elemen peta position: relative, jadi ukurannya diatur pembungkus ini. */}
      <div className="absolute inset-0">
        <div ref={container} className="h-full w-full" />
      </div>
      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-muted/60 text-sm text-muted-foreground">{error}</div>
      )}
    </>
  );
}

function lastIndexAtOrBefore(times: number[], t: number): number {
  let lo = 0;
  let hi = times.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid]! <= t) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

/** Posisi di antara dua titik berurutan agar marker bergerak halus saat diputar. */
function interpolate(track: Track, i: number, t: number): [number, number] {
  const a = track.points[i]!;
  const b = track.points[i + 1];
  const ta = track.times[i]!;
  const tb = track.times[i + 1];
  if (!b || tb === undefined || tb - ta > MAX_INTERPOLATE_GAP_MS || tb === ta) return [a.lng, a.lat];
  const k = Math.min(Math.max((t - ta) / (tb - ta), 0), 1);
  return [a.lng + (b.lng - a.lng) * k, a.lat + (b.lat - a.lat) * k];
}

function summarize(track: Track) {
  let distance = 0;
  let maxSpeed: number | null = null;
  for (let i = 0; i < track.points.length; i++) {
    const p = track.points[i]!;
    if (p.speed !== null) maxSpeed = Math.max(maxSpeed ?? 0, p.speed);
    if (i > 0) distance += distanceMeters(track.points[i - 1]!, p);
  }
  const duration = track.times.length > 1 ? track.times.at(-1)! - track.times[0]! : 0;
  return { distance, duration, maxSpeed };
}
