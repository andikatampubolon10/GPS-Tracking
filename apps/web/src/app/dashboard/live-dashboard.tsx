'use client';

import {
  type CourierAreaEvent,
  type CourierAreaStatus,
  type HistoryResponse,
  type LiveCourier,
  type LocationUpdateEvent,
  RECENT_TRAIL_MS,
} from '@gps/shared';
import { Battery, BatteryLow, BatteryMedium, History, MapPinCheck, MapPinOff, Phone, Search, X } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useSession } from '@/components/session-provider';
import { areaStatusClass, areaStatusText } from '@/lib/area-status';
import { formatDateTime, formatHourMinute, formatSpeed, formatTime, timeAgo } from '@/lib/format';
import { useGeofences } from '@/lib/use-geofences';
import { type ConnectionState, useLiveCouriers } from '@/lib/use-live-couriers';
import { LiveMap } from './live-map';

interface TrailPoint {
  lngLat: [number, number];
  t: number;
}

interface Toast {
  id: number;
  courierName: string;
  event: CourierAreaEvent;
}

/** Lama toast kedatangan tampil (A-10). */
const TOAST_MS = 8_000;

export function LiveDashboard() {
  const { api } = useSession();
  const [selectedId, setSelectedIdState] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [trail, setTrail] = useState<TrailPoint[]>([]);
  const selectedRef = useRef<string | null>(null);

  /** Ganti kurir terpilih; jejak lama dikosongkan sebelum jejak kurir baru dimuat. */
  const setSelectedId = useCallback((next: string | null | ((cur: string | null) => string | null)) => {
    const id = typeof next === 'function' ? next(selectedRef.current) : next;
    if (id === selectedRef.current) return;
    selectedRef.current = id;
    setSelectedIdState(id);
    setTrail([]);
  }, []);

  // Update live untuk kurir terpilih memperpanjang jejaknya.
  const onLocation = useCallback((e: LocationUpdateEvent) => {
    if (e.courierId !== selectedRef.current) return;
    const t = Date.parse(e.recordedAt);
    setTrail((prev) => {
      if (prev.length > 0 && prev[prev.length - 1]!.t >= t) return prev;
      return [...prev, { lngLat: [e.lng, e.lat] as [number, number], t }].filter((p) => p.t >= t - RECENT_TRAIL_MS);
    });
  }, []);

  const { geofences, reload: reloadGeofences } = useGeofences();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastSeq = useRef(0);
  const namesRef = useRef(new Map<string, string>());

  // Toast singkat saat kurir sampai di area (A-10).
  const onArea = useCallback((event: CourierAreaEvent) => {
    if (event.type !== 'enter') return;
    const id = ++toastSeq.current;
    const courierName = namesRef.current.get(event.courierId) ?? 'Kurir';
    setToasts((prev) => [...prev.slice(-3), { id, courierName, event }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), TOAST_MS);
  }, []);

  const { couriers, loading, error, connection, now } = useLiveCouriers({
    onLocation,
    onArea,
    onGeofenceChanged: reloadGeofences,
  });

  useEffect(() => {
    namesRef.current = new Map([...couriers.values()].map((c) => [c.courierId, c.name]));
  }, [couriers]);

  // Jejak 30 menit terakhir saat kurir dipilih (W-04).
  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    const to = Date.now() + 60_000;
    api<HistoryResponse>(`couriers/${selectedId}/history`, {
      query: { from: new Date(to - 60_000 - RECENT_TRAIL_MS).toISOString(), to: new Date(to).toISOString() },
      signal: controller.signal,
    })
      .then((res) => {
        setTrail((live) => {
          const fromHistory = res.points.map((p) => ({ lngLat: [p.lng, p.lat] as [number, number], t: Date.parse(p.recordedAt) }));
          const last = fromHistory.at(-1)?.t ?? 0;
          return [...fromHistory, ...live.filter((p) => p.t > last)];
        });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [selectedId, api]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...couriers.values()]
      .filter((c) => !q || c.name.toLowerCase().includes(q) || c.phone?.includes(q))
      .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name, 'id'));
  }, [couriers, query]);

  const all = useMemo(() => [...couriers.values()], [couriers]);
  const onlineCount = all.filter((c) => c.online).length;
  const selected = selectedId ? couriers.get(selectedId) ?? null : null;
  const trailCoords = useMemo(() => trail.map((p) => p.lngLat), [trail]);

  return (
    <div className="grid flex-1 grid-cols-1 md:grid-cols-[340px_1fr]">
      <aside className="flex max-h-[45vh] flex-col border-b md:max-h-none md:border-r md:border-b-0">
        <div className="space-y-3 border-b p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium">Kurir</h2>
            <ConnectionBadge state={connection} />
          </div>
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-emerald-600">{onlineCount} online</span> dari {all.length} kurir aktif
          </p>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama atau telepon"
              className="pl-8"
              aria-label="Cari kurir"
            />
          </div>
        </div>

        <ul className="flex-1 overflow-y-auto">
          {loading && <li className="p-4 text-sm text-muted-foreground">Memuat kurir…</li>}
          {error && <li className="p-4 text-sm text-destructive">{error}</li>}
          {!loading && !error && list.length === 0 && (
            <li className="p-4 text-sm text-muted-foreground">
              {all.length === 0 ? 'Belum ada akun kurir aktif.' : 'Tidak ada kurir yang cocok.'}
            </li>
          )}
          {list.map((c) => (
            <li key={c.courierId}>
              <button
                type="button"
                onClick={() => setSelectedId((id) => (id === c.courierId ? null : c.courierId))}
                className={`flex w-full items-center gap-3 border-b px-4 py-3 text-left transition-colors hover:bg-muted/60 ${
                  c.courierId === selectedId ? 'bg-muted' : ''
                }`}
                aria-pressed={c.courierId === selectedId}
              >
                <span
                  className={`size-2.5 shrink-0 rounded-full ${c.online ? 'bg-emerald-500' : 'bg-zinc-300'}`}
                  aria-label={c.online ? 'online' : 'offline'}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{c.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {c.online ? 'Online' : 'Offline'} · {timeAgo(c.lastSeenAt, now)}
                    {!c.position && c.lastSeenAt && ' · lokasi belum akurat'}
                  </span>
                  {c.areaStatus && <AreaStatusLine status={c.areaStatus} />}
                </span>
                <BatteryLevel value={c.position?.battery ?? null} />
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="relative min-h-[55vh] md:min-h-0">
        <LiveMap couriers={all} selectedId={selectedId} onSelect={setSelectedId} trail={trailCoords} areas={geofences} />
        {selected && <CourierDetail courier={selected} now={now} onClose={() => setSelectedId(null)} trailPoints={trail.length} />}
        <ToastStack toasts={toasts} onOpen={setSelectedId} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
      </section>
    </div>
  );
}

function CourierDetail({
  courier,
  now,
  onClose,
  trailPoints,
}: {
  courier: LiveCourier;
  now: number;
  onClose: () => void;
  trailPoints: number;
}) {
  const p = courier.position;
  return (
    <div className="absolute top-3 left-3 z-10 w-72 rounded-xl bg-background/95 p-4 text-sm shadow-lg ring-1 ring-foreground/10 backdrop-blur">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-medium">{courier.name}</div>
          <div className={`text-xs ${courier.online ? 'text-emerald-600' : 'text-muted-foreground'}`}>
            {courier.online ? 'Online' : 'Offline'} · update {timeAgo(courier.lastSeenAt, now)}
          </div>
        </div>
        <button type="button" onClick={onClose} className="rounded-md p-1 text-muted-foreground hover:bg-muted" aria-label="Tutup">
          <X className="size-4" />
        </button>
      </div>

      {courier.areaStatus && (
        <div
          className={`mt-3 rounded-lg px-2.5 py-2 text-xs ${
            courier.areaStatus.type === 'enter' ? 'bg-emerald-50' : 'bg-amber-50'
          }`}
        >
          <AreaStatusLine status={courier.areaStatus} />
        </div>
      )}

      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
        <Item label="Posisi terakhir" value={p ? formatTime(p.recordedAt) : '—'} />
        <Item label="Kecepatan" value={p ? formatSpeed(p.speed) : '—'} />
        <Item label="Baterai" value={p?.battery != null ? `${p.battery}%` : '—'} />
        <Item label="Akurasi" value={p ? `±${Math.round(p.accuracy)} m` : '—'} />
        {p && (
          <div className="col-span-2">
            <dt className="text-muted-foreground">Koordinat</dt>
            <dd className="font-mono">
              {p.lat.toFixed(6)}, {p.lng.toFixed(6)}
            </dd>
          </div>
        )}
        {courier.phone && (
          <div className="col-span-2 flex items-center gap-1.5">
            <Phone className="size-3.5 text-muted-foreground" />
            <a href={`tel:${courier.phone}`} className="underline-offset-2 hover:underline">
              {courier.phone}
            </a>
          </div>
        )}
      </dl>

      <p className="mt-3 text-xs text-muted-foreground">
        {trailPoints > 1 ? `Garis biru: jejak 30 menit terakhir (${trailPoints} titik).` : 'Belum ada jejak dalam 30 menit terakhir.'}
        {!p && courier.lastSeenAt && ` Data terakhir ${formatDateTime(courier.lastSeenAt)} belum cukup akurat untuk peta.`}
      </p>

      <Link
        href={`/dashboard/history?courier=${courier.courierId}`}
        className={buttonVariants({ variant: 'outline', size: 'sm', className: 'mt-3 w-full' })}
      >
        <History />
        Lihat riwayat
      </Link>
    </div>
  );
}

/** "Sudah sampai di Area X · 10.32" (A-08) atau "Meninggalkan Area X · 10.40" (A-09). */
function AreaStatusLine({ status }: { status: CourierAreaStatus }) {
  const Icon = status.type === 'enter' ? MapPinCheck : MapPinOff;
  return (
    <span className={`flex min-w-0 items-center gap-1 text-xs font-medium ${areaStatusClass(status)}`}>
      <Icon className="size-3.5 shrink-0" />
      <span className="truncate">
        {areaStatusText(status)} · {formatHourMinute(status.at)}
      </span>
    </span>
  );
}

function ToastStack({
  toasts,
  onOpen,
  onDismiss,
}: {
  toasts: Toast[];
  onOpen: (courierId: string) => void;
  onDismiss: (id: number) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="pointer-events-none absolute top-3 right-3 z-20 flex w-80 max-w-[calc(100%-1.5rem)] flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex items-start gap-2 rounded-xl bg-background/95 p-3 text-sm shadow-lg ring-1 ring-emerald-600/20 backdrop-blur"
        >
          <MapPinCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" />
          <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpen(t.event.courierId)}>
            <span className="block truncate font-medium">{t.courierName}</span>
            <span className="block text-xs text-muted-foreground">
              Sudah sampai di <span className="font-medium text-foreground">{t.event.areaName}</span> ·{' '}
              {formatHourMinute(t.event.at)}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            className="rounded-md p-0.5 text-muted-foreground hover:bg-muted"
            aria-label="Tutup notifikasi"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function BatteryLevel({ value }: { value: number | null }) {
  if (value === null) return null;
  const Icon = value <= 20 ? BatteryLow : value <= 60 ? BatteryMedium : Battery;
  return (
    <span className={`flex shrink-0 items-center gap-1 text-xs ${value <= 20 ? 'text-destructive' : 'text-muted-foreground'}`}>
      <Icon className="size-4" />
      {value}%
    </span>
  );
}

function ConnectionBadge({ state }: { state: ConnectionState }) {
  const map = {
    live: { text: 'Realtime', cls: 'bg-emerald-50 text-emerald-700' },
    connecting: { text: 'Menyambung…', cls: 'bg-muted text-muted-foreground' },
    reconnecting: { text: 'Terputus, menyambung ulang…', cls: 'bg-amber-50 text-amber-700' },
  }[state];
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${map.cls}`}>{map.text}</span>;
}
