'use client';

import type { Place } from '@gps/shared';
import { Loader2, MapPin, Search, X } from 'lucide-react';
import type { Map as MapLibreMap, Marker } from 'maplibre-gl';
import { useEffect, useId, useRef, useState } from 'react';
import { useSession } from '@/components/session-provider';
import type { MapLibreLib } from './use-maplibre';

const DEBOUNCE_MS = 350;

/** "-6.1957, 106.8214" atau "-6.1957 106.8214" → koordinat, tanpa memanggil layanan pencarian. */
export function parseCoordinates(text: string): { lat: number; lng: number } | null {
  const m = text.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

type Result = { kind: 'idle' } | { kind: 'loading' } | { kind: 'done'; places: Place[] } | { kind: 'error'; message: string };

/**
 * Kotak cari lokasi di atas peta: ketik nama tempat, jalan, kelurahan, atau koordinat,
 * lalu peta pindah ke sana dan ditandai pin merah. Hasil di dekat pusat peta diutamakan.
 */
export function PlaceSearch({ map, lib, className = '' }: { map: MapLibreMap | null; lib: MapLibreLib | null; className?: string }) {
  const { api } = useSession();
  const listId = useId();
  const [text, setText] = useState('');
  const [result, setResult] = useState<Result>({ kind: 'idle' });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const marker = useRef<Marker | null>(null);
  const root = useRef<HTMLDivElement>(null);

  // Cari otomatis setelah berhenti mengetik.
  useEffect(() => {
    const q = text.trim();
    if (q.length < 2 || parseCoordinates(q)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setResult({ kind: 'loading' });
      const center = map?.getCenter();
      api<Place[]>('places/search', {
        query: { q, lat: center?.lat.toFixed(4), lng: center?.lng.toFixed(4), zoom: map?.getZoom().toFixed(0) },
        signal: controller.signal,
      }).then(
        (places) => {
          setResult({ kind: 'done', places });
          setActive(0);
        },
        (err: unknown) => {
          if (controller.signal.aborted) return;
          setResult({ kind: 'error', message: err instanceof Error ? err.message : 'Pencarian gagal' });
        },
      );
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text, api, map]);

  // Tutup daftar saat klik di luar.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  useEffect(
    () => () => {
      marker.current?.remove();
    },
    [],
  );

  const coords = parseCoordinates(text);
  const places: Place[] = coords
    ? [{ id: 'coords', name: `${coords.lat}, ${coords.lng}`, label: 'Koordinat', lat: coords.lat, lng: coords.lng, bbox: null }]
    : text.trim().length >= 2 && result.kind === 'done'
      ? result.places
      : [];

  const pick = (place: Place) => {
    if (!map || !lib) return;
    setOpen(false);
    setText(place.name);
    const [w, s, e, n] = place.bbox ?? [0, 0, 0, 0];
    // Tempat berupa area (mal, kelurahan, kota): tampilkan seluruhnya; titik: perbesar ke tingkat jalan.
    if (place.bbox && (e - w > 0.0005 || n - s > 0.0005)) {
      map.fitBounds(
        [
          [w, s],
          [e, n],
        ],
        { padding: 60, maxZoom: 18, duration: 900 },
      );
    } else {
      map.flyTo({ center: [place.lng, place.lat], zoom: 17, duration: 900 });
    }
    marker.current?.remove();
    marker.current = new lib.Marker({ color: '#dc2626' }).setLngLat([place.lng, place.lat]).addTo(map);
  };

  const clear = () => {
    setText('');
    setResult({ kind: 'idle' });
    marker.current?.remove();
    marker.current = null;
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, places.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const place = places[active] ?? places[0];
      if (place) pick(place);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const showList = open && text.trim().length >= 2;

  return (
    <div ref={root} className={`relative w-80 max-w-[calc(100%-1.5rem)] ${className}`}>
      <div className="flex items-center gap-2 rounded-xl bg-background/95 px-3 shadow-lg ring-1 ring-foreground/10 backdrop-blur">
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="Cari tempat, jalan, atau koordinat"
          className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-label="Cari lokasi di peta"
          autoComplete="off"
        />
        {result.kind === 'loading' && !coords && <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />}
        {text && (
          <button type="button" onClick={clear} className="rounded-md p-0.5 text-muted-foreground hover:bg-muted" aria-label="Hapus pencarian">
            <X className="size-4" />
          </button>
        )}
      </div>

      {showList && (
        <ul id={listId} role="listbox" className="absolute inset-x-0 top-full mt-1.5 max-h-80 overflow-y-auto rounded-xl bg-background py-1 shadow-lg ring-1 ring-foreground/10">
          {places.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(p)}
                className={`flex w-full items-start gap-2 px-3 py-2 text-left text-sm ${i === active ? 'bg-muted' : ''}`}
              >
                <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{p.name}</span>
                  {p.label && <span className="block truncate text-xs text-muted-foreground">{p.label}</span>}
                </span>
              </button>
            </li>
          ))}
          {!coords && result.kind === 'done' && places.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted-foreground">Tidak ditemukan. Coba nama lain atau tambahkan nama kota.</li>
          )}
          {!coords && result.kind === 'error' && <li className="px-3 py-2 text-sm text-destructive">{result.message}</li>}
          {!coords && result.kind === 'loading' && places.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted-foreground">Mencari…</li>
          )}
        </ul>
      )}
    </div>
  );
}
