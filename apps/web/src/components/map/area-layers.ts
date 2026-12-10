import { type BBox, type Geofence, ringBBox } from '@gps/shared';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';

const SOURCE = 'areas';
export const AREA_FILL_LAYER = 'areas-fill';
const LINE_LAYER = 'areas-line';
const LABEL_LAYER = 'areas-label';

/**
 * Gambar semua area sebagai poligon berwarna dengan nama di tengahnya. Area nonaktif
 * digambar pudar dengan garis putus-putus. `hiddenId` disembunyikan (mis. sedang diedit).
 */
export function setAreas(map: MapLibreMap, areas: Geofence[], opts: { hiddenId?: string | null; selectedId?: string | null } = {}) {
  const data: GeoJSON.FeatureCollection<GeoJSON.Polygon> = {
    type: 'FeatureCollection',
    features: areas
      .filter((a) => a.id !== opts.hiddenId)
      .map((a) => ({
        type: 'Feature',
        id: a.id,
        properties: { id: a.id, name: a.name, color: a.color, active: a.isActive, selected: a.id === opts.selectedId },
        geometry: a.area,
      })),
  };

  const source = map.getSource(SOURCE) as GeoJSONSource | undefined;
  if (source) {
    source.setData(data);
    return;
  }

  // Area digambar di bawah label jalan pertama agar nama jalan tetap terbaca.
  const beforeId = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
  map.addSource(SOURCE, { type: 'geojson', data });
  map.addLayer(
    {
      id: AREA_FILL_LAYER,
      type: 'fill',
      source: SOURCE,
      paint: {
        'fill-color': ['get', 'color'],
        'fill-opacity': ['case', ['get', 'selected'], 0.32, ['get', 'active'], 0.18, 0.06],
      },
    },
    beforeId,
  );
  map.addLayer(
    {
      id: LINE_LAYER,
      type: 'line',
      source: SOURCE,
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['case', ['get', 'selected'], 3.5, 2],
        'line-opacity': ['case', ['get', 'active'], 0.9, 0.45],
        'line-dasharray': ['case', ['get', 'active'], ['literal', [1, 0]], ['literal', [2, 2]]],
      },
    },
    beforeId,
  );
  map.addLayer({
    id: LABEL_LAYER,
    type: 'symbol',
    source: SOURCE,
    layout: {
      'text-field': ['get', 'name'],
      'text-font': ['Noto Sans Bold'],
      'text-size': 12,
      'text-allow-overlap': false,
    },
    paint: {
      'text-color': ['get', 'color'],
      'text-halo-color': '#ffffff',
      'text-halo-width': 1.5,
      'text-opacity': ['case', ['get', 'active'], 1, 0.6],
    },
  });
}

export function areaBBox(area: Geofence): BBox {
  return ringBBox(area.area.coordinates[0]!);
}

export function fitArea(map: MapLibreMap, area: Geofence, padding = 80) {
  const [minLng, minLat, maxLng, maxLat] = areaBBox(area);
  map.fitBounds(
    [
      [minLng, minLat],
      [maxLng, maxLat],
    ],
    { padding, maxZoom: 17, duration: 700 },
  );
}
