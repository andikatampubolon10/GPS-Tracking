'use client';

import type { Map as MapLibreMap } from 'maplibre-gl';
import { type RefObject, useEffect, useState } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';

/** Peta dasar OpenFreeMap: gratis, tanpa API key, data OpenStreetMap. */
export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

/** Titik awal bila belum ada posisi kurir (Jakarta). */
export const DEFAULT_CENTER: [number, number] = [106.8272, -6.1754];

export type MapLibreLib = typeof import('maplibre-gl');

/**
 * Buat peta MapLibre di elemen container. maplibre-gl dimuat dinamis karena
 * butuh `window`; peta baru dikembalikan setelah style selesai dimuat.
 */
export function useMapLibre(container: RefObject<HTMLDivElement | null>) {
  const [map, setMap] = useState<{ map: MapLibreMap; lib: MapLibreLib } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let disposed = false;
    let instance: MapLibreMap | undefined;

    void import('maplibre-gl')
      .then((maplibregl) => {
        if (disposed || !container.current) return;
        // Worker disajikan dari public/ (lihat scripts/copy-maplibre-worker.mjs).
        maplibregl.setWorkerUrl(`/maplibre-gl-worker.mjs?v=${maplibregl.getVersion()}`);
        const created = new maplibregl.Map({
          container: container.current,
          style: MAP_STYLE_URL,
          center: DEFAULT_CENTER,
          zoom: 11,
          attributionControl: { compact: true },
        });
        instance = created;
        created.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
        created.once('load', () => {
          if (!disposed) setMap({ map: created, lib: maplibregl });
        });
        created.on('error', (e) => {
          if (!created.loaded()) setError(e.error?.message ?? 'Peta gagal dimuat');
        });
      })
      .catch(() => setError('Peta gagal dimuat'));

    return () => {
      disposed = true;
      instance?.remove();
      setMap(null);
    };
  }, [container]);

  return { map: map?.map ?? null, lib: map?.lib ?? null, error };
}

/** Pastikan sumber GeoJSON garis ada, lalu isi koordinatnya. */
export function setLine(
  map: MapLibreMap,
  id: string,
  coordinates: [number, number][],
  paint: { color: string; width: number; opacity?: number; dashed?: boolean },
) {
  const data: GeoJSON.Feature<GeoJSON.LineString> = {
    type: 'Feature',
    properties: {},
    geometry: { type: 'LineString', coordinates },
  };
  const source = map.getSource(id) as { setData?: (d: GeoJSON.Feature) => void } | undefined;
  if (source?.setData) {
    source.setData(data);
    return;
  }
  map.addSource(id, { type: 'geojson', data });
  map.addLayer({
    id,
    type: 'line',
    source: id,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': paint.color,
      'line-width': paint.width,
      'line-opacity': paint.opacity ?? 1,
      ...(paint.dashed && { 'line-dasharray': [1, 2] }),
    },
  });
}

export function removeLayer(map: MapLibreMap, id: string) {
  if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(id)) map.removeSource(id);
}
