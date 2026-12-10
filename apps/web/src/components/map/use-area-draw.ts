'use client';

import type { Map as MapLibreMap } from 'maplibre-gl';
import type { TerraDraw } from 'terra-draw';
import { useEffect, useState } from 'react';

export type AreaDraw = TerraDraw;

const DRAW_COLOR = '#2563eb';

/**
 * Terra Draw di atas peta MapLibre untuk menggambar area poligon (A-01) dan menggeser
 * titik sudutnya (A-04). Garis yang saling memotong ditolak saat digambar maupun digeser
 * (A-02). Dimuat dinamis karena butuh `window`.
 */
export function useAreaDraw(map: MapLibreMap | null): AreaDraw | null {
  const [draw, setDraw] = useState<AreaDraw | null>(null);

  useEffect(() => {
    if (!map) return;
    let disposed = false;
    let instance: AreaDraw | undefined;

    void Promise.all([import('terra-draw'), import('terra-draw-maplibre-gl-adapter')]).then(([td, adapter]) => {
      if (disposed) return;
      const notSelfIntersecting = td.ValidateNotSelfIntersecting;
      instance = new td.TerraDraw({
        adapter: new adapter.TerraDrawMapLibreGLAdapter({ map, prefixId: 'area-draw' }),
        modes: [
          new td.TerraDrawPolygonMode({
            // Titik yang membuat garis saling memotong tidak bisa ditambahkan.
            validation: (feature, { updateType }) =>
              updateType === 'provisional' ? { valid: true } : notSelfIntersecting(feature),
            keyEvents: { cancel: 'Escape', finish: 'Enter' },
            styles: {
              fillColor: DRAW_COLOR,
              fillOpacity: 0.2,
              outlineColor: DRAW_COLOR,
              outlineWidth: 2,
              closingPointColor: '#ffffff',
              closingPointOutlineColor: DRAW_COLOR,
              closingPointWidth: 6,
              closingPointOutlineWidth: 2,
            },
          }),
          new td.TerraDrawSelectMode({
            flags: {
              polygon: {
                feature: {
                  draggable: true,
                  validation: (feature) => notSelfIntersecting(feature),
                  coordinates: { draggable: true, midpoints: true, deletable: true },
                },
              },
            },
            keyEvents: { deselect: null, delete: null, rotate: null, scale: null },
          }),
        ],
      });
      instance.start();
      setDraw(instance);
    });

    return () => {
      disposed = true;
      // Saat halaman ditutup, peta bisa sudah dihapus lebih dulu (efek useMapLibre dibersihkan
      // sebelum efek ini) sehingga layer Terra Draw ikut hilang; tidak ada lagi yang perlu dibersihkan.
      try {
        instance?.stop();
      } catch {
        // abaikan
      }
      setDraw(null);
    };
  }, [map]);

  return draw;
}

/** Warnai poligon yang sedang diedit sesuai warna area yang dipilih. */
export function setDrawColor(draw: AreaDraw, color: string) {
  const c = color as `#${string}`;
  draw.setModeStyles('select', {
    selectedPolygonColor: c,
    selectedPolygonFillOpacity: 0.25,
    selectedPolygonOutlineColor: c,
    selectedPolygonOutlineWidth: 2,
    selectionPointColor: '#ffffff',
    selectionPointOutlineColor: c,
    selectionPointWidth: 6,
    selectionPointOutlineWidth: 2,
    midPointColor: c,
    midPointOutlineColor: '#ffffff',
    midPointWidth: 4,
    midPointOutlineWidth: 1,
  });
}
