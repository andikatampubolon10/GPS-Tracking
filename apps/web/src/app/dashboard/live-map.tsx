'use client';

import type { Geofence, LiveCourier } from '@gps/shared';
import { useEffect, useRef } from 'react';
import { setAreas } from '@/components/map/area-layers';
import { CourierMarker } from '@/components/map/courier-marker';
import { removeLayer, setLine, useMapLibre } from '@/components/map/use-maplibre';

const TRAIL_LAYER = 'trail';

interface Props {
  couriers: LiveCourier[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Jejak 30 menit kurir terpilih, [lng, lat] urut waktu. */
  trail: [number, number][];
  /** Area poligon (Fase 2) yang digambar sebagai latar. */
  areas: Geofence[];
}

/** Peta live (W-02): satu marker per kurir yang punya posisi, bergerak halus saat ada update. */
export function LiveMap({ couriers, selectedId, onSelect, trail, areas }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const { map, lib, error } = useMapLibre(container);
  const markers = useRef(new Map<string, { marker: CourierMarker; recordedAt: string }>());
  const onSelectRef = useRef(onSelect);
  const fitted = useRef(false);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  // Sinkronkan marker dengan daftar kurir.
  useEffect(() => {
    if (!map || !lib) return;
    const seen = new Set<string>();
    for (const c of couriers) {
      if (!c.position) continue;
      seen.add(c.courierId);
      const lngLat: [number, number] = [c.position.lng, c.position.lat];
      const tone = c.online ? 'online' : 'offline';
      const selected = c.courierId === selectedId;
      const entry = markers.current.get(c.courierId);
      if (!entry) {
        const marker = new CourierMarker(lib, map, lngLat, c.name, () => onSelectRef.current(c.courierId));
        marker.update({ tone, selected });
        markers.current.set(c.courierId, { marker, recordedAt: c.position.recordedAt });
        continue;
      }
      if (entry.recordedAt !== c.position.recordedAt) {
        entry.marker.moveTo(lngLat);
        entry.recordedAt = c.position.recordedAt;
      }
      entry.marker.update({ name: c.name, tone, selected });
    }
    for (const [id, entry] of markers.current) {
      if (!seen.has(id)) {
        entry.marker.remove();
        markers.current.delete(id);
      }
    }

    // Saat pertama kali ada posisi, tampilkan semua kurir dalam satu layar.
    if (!fitted.current) {
      const positions = couriers.flatMap((c) => (c.position ? [[c.position.lng, c.position.lat] as [number, number]] : []));
      if (positions.length > 0) {
        fitted.current = true;
        if (positions.length === 1) {
          map.jumpTo({ center: positions[0], zoom: 15 });
        } else {
          const bounds = new lib.LngLatBounds(positions[0], positions[0]);
          for (const p of positions) bounds.extend(p);
          map.fitBounds(bounds, { padding: 80, maxZoom: 15, duration: 0 });
        }
      }
    }
  }, [map, lib, couriers, selectedId]);

  useEffect(() => {
    const current = markers.current;
    return () => {
      for (const entry of current.values()) entry.marker.remove();
      current.clear();
    };
  }, [map]);

  // Pusatkan peta saat kurir dipilih (hanya saat pilihan berubah, tidak tiap update posisi).
  const selectedPosition = couriers.find((c) => c.courierId === selectedId)?.position;
  const selectedLngLat = selectedPosition ? ([selectedPosition.lng, selectedPosition.lat] as [number, number]) : null;
  const selectedLngLatRef = useRef(selectedLngLat);
  useEffect(() => {
    selectedLngLatRef.current = selectedLngLat;
  });
  useEffect(() => {
    const target = selectedLngLatRef.current;
    if (!map || !selectedId || !target) return;
    map.flyTo({ center: target, zoom: Math.max(map.getZoom(), 15), duration: 800 });
  }, [map, selectedId]);

  useEffect(() => {
    if (!map) return;
    setAreas(map, areas.filter((a) => a.isActive));
  }, [map, areas]);

  useEffect(() => {
    if (!map) return;
    if (trail.length < 2) {
      removeLayer(map, TRAIL_LAYER);
      return;
    }
    setLine(map, TRAIL_LAYER, trail, { color: '#2563eb', width: 4, opacity: 0.75 });
  }, [map, trail]);

  return (
    <div className="relative h-full min-h-80 w-full">
      {/* maplibre memberi elemen peta position: relative, jadi ukurannya diatur pembungkus ini. */}
      <div className="absolute inset-0">
        <div ref={container} className="h-full w-full" />
      </div>
      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-muted/60 p-4 text-sm text-muted-foreground">
          {error}
        </div>
      )}
    </div>
  );
}
