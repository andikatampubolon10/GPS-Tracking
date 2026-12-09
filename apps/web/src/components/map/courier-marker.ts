import type { Map as MapLibreMap, Marker } from 'maplibre-gl';
import type { MapLibreLib } from './use-maplibre';

/** Lama animasi perpindahan marker; mendekati interval kirim kurir agar gerakan tampak mulus. */
const ANIMATION_MS = 1_500;

export type MarkerTone = 'online' | 'offline' | 'playback';

const TONE_CLASS: Record<MarkerTone, string> = {
  online: 'bg-emerald-500',
  offline: 'bg-zinc-400',
  playback: 'bg-blue-600',
};

/**
 * Marker kurir dengan label nama. Perpindahan posisi dianimasikan (W-02: marker bergerak
 * halus tanpa refresh) dengan interpolasi linear per frame.
 */
export class CourierMarker {
  private readonly marker: Marker;
  private readonly dot: HTMLSpanElement;
  private readonly label: HTMLSpanElement;
  private readonly root: HTMLDivElement;
  private frame = 0;
  private current: [number, number];

  constructor(
    maplibregl: MapLibreLib,
    map: MapLibreMap,
    lngLat: [number, number],
    name: string,
    onClick?: () => void,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'flex cursor-pointer flex-col items-center gap-1';
    this.label = document.createElement('span');
    this.label.className =
      'max-w-40 truncate rounded-md bg-background/95 px-1.5 py-0.5 text-[11px] font-medium text-foreground shadow ring-1 ring-foreground/10';
    this.label.textContent = name;
    this.dot = document.createElement('span');
    this.root.append(this.label, this.dot);
    if (onClick) {
      this.root.addEventListener('click', (e) => {
        e.stopPropagation();
        onClick();
      });
    }

    this.current = lngLat;
    this.marker = new maplibregl.Marker({ element: this.root, anchor: 'bottom' }).setLngLat(lngLat).addTo(map);
    this.update({ tone: 'online', selected: false });
  }

  update(opts: { name?: string; tone: MarkerTone; selected: boolean }) {
    if (opts.name !== undefined) this.label.textContent = opts.name;
    this.dot.className = [
      'block size-4 rounded-full border-2 border-white shadow-md transition-transform',
      TONE_CLASS[opts.tone],
      opts.selected ? 'scale-125 ring-4 ring-blue-500/40' : '',
    ].join(' ');
    this.root.style.zIndex = opts.selected ? '10' : '';
  }

  /** Geser marker ke posisi baru; `animate=false` untuk lompat langsung (mis. slider playback). */
  moveTo(target: [number, number], animate = true) {
    cancelAnimationFrame(this.frame);
    if (!animate) {
      this.current = target;
      this.marker.setLngLat(target);
      return;
    }
    const from = this.current;
    const start = performance.now();
    const step = (t: number) => {
      const k = Math.min((t - start) / ANIMATION_MS, 1);
      this.current = [from[0] + (target[0] - from[0]) * k, from[1] + (target[1] - from[1]) * k];
      this.marker.setLngLat(this.current);
      if (k < 1) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  remove() {
    cancelAnimationFrame(this.frame);
    this.marker.remove();
  }
}
