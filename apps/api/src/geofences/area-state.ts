import {
  type BBox,
  distanceToRingMeters,
  type CourierAreaStatus,
  GEOFENCE_RULES,
  type GeofenceEventType,
  pointInRing,
  type Position,
} from '@gps/shared';

/** Area aktif di memori server: dicek terhadap setiap titik GPS tanpa query database. */
export interface CachedArea {
  id: string;
  name: string;
  ring: Position[];
  bbox: BBox;
}

/** Status satu kurir terhadap satu area, disimpan di hash Redis courier:{id}:areas. */
export interface AreaState {
  /** Status yang sudah dikonfirmasi. */
  inside: boolean;
  /** Jumlah titik berturut-turut yang berlawanan dengan `inside`. */
  streak: number;
  /** Titik pertama dari rangkaian berlawanan; dipakai sebagai waktu/koordinat event. */
  pending: { at: number; lat: number; lng: number } | null;
  /** Waktu transisi terakhir yang dikonfirmasi; null bila belum pernah masuk. */
  changedAt: number | null;
}

export interface TrackPoint {
  lat: number;
  lng: number;
  accuracy: number;
  /** Waktu titik diambil di HP (epoch ms). */
  at: number;
}

export interface AreaTransition {
  geofenceId: string;
  areaName: string;
  type: GeofenceEventType;
  at: number;
  lat: number;
  lng: number;
}

export interface TrackResult {
  /** Status per area setelah titik diproses; area berstatus awal tidak disimpan. */
  states: Map<string, AreaState>;
  /** Area yang statusnya berubah (perlu ditulis ulang atau dihapus dari Redis). */
  changed: Set<string>;
  /** Waktu titik terbaru yang sudah diproses. */
  lastTs: number;
  transitions: AreaTransition[];
}

const initialState = (): AreaState => ({ inside: false, streak: 0, pending: null, changedAt: null });

/** Titik jelas di dalam/di luar area: akurat dan cukup jauh dari garis tepi, jadi satu titik sudah cukup. */
function isClearlyOnOneSide(p: TrackPoint, area: CachedArea): boolean {
  if (p.accuracy > GEOFENCE_RULES.fastMaxAccuracyM) return false;
  const margin = Math.max(p.accuracy * GEOFENCE_RULES.fastEdgeFactor, GEOFENCE_RULES.fastMinEdgeM);
  return distanceToRingMeters([p.lng, p.lat], area.ring) > margin;
}

const isInitial = (s: AreaState) => !s.inside && s.streak === 0 && s.changedAt === null;

/**
 * Deteksi masuk/keluar area (A-05, A-06). Titik diproses urut waktu; titik dengan akurasi
 * buruk atau lebih lama dari titik yang sudah diproses diabaikan. Status baru berubah setelah
 * GEOFENCE_RULES.confirmPoints titik berturut-turut, agar tidak berkedip di tepi area; titik yang
 * akurat dan jauh dari garis tepi langsung mengubah status.
 */
export function trackAreas(input: {
  areas: CachedArea[];
  states: Map<string, AreaState>;
  lastTs: number;
  points: TrackPoint[];
}): TrackResult {
  const states = new Map(input.states);
  const changed = new Set<string>();
  const transitions: AreaTransition[] = [];
  let lastTs = input.lastTs;

  const points = input.points
    .filter((p) => p.accuracy <= GEOFENCE_RULES.maxAccuracyM)
    .sort((a, b) => a.at - b.at);

  for (const p of points) {
    if (p.at <= lastTs) continue;
    lastTs = p.at;

    for (const area of input.areas) {
      const inside = pointInRing([p.lng, p.lat], area.ring, area.bbox);
      const prev = states.get(area.id) ?? initialState();
      let next: AreaState;

      if (inside === prev.inside) {
        if (prev.streak === 0) continue;
        next = { ...prev, streak: 0, pending: null };
      } else {
        const streak = prev.streak + 1;
        const pending = prev.pending ?? { at: p.at, lat: p.lat, lng: p.lng };
        if (streak >= GEOFENCE_RULES.confirmPoints || isClearlyOnOneSide(p, area)) {
          next = { inside, streak: 0, pending: null, changedAt: pending.at };
          transitions.push({
            geofenceId: area.id,
            areaName: area.name,
            type: inside ? 'enter' : 'exit',
            at: pending.at,
            lat: pending.lat,
            lng: pending.lng,
          });
        } else {
          next = { ...prev, streak, pending };
        }
      }

      changed.add(area.id);
      if (isInitial(next)) states.delete(area.id);
      else states.set(area.id, next);
    }
  }

  return { states, changed, lastTs, transitions };
}

/**
 * Status yang ditampilkan di dashboard: area yang terakhir dimasuki dan masih ditempati;
 * bila tidak berada di area mana pun, area yang terakhir ditinggalkan.
 */
export function areaStatus(states: Map<string, AreaState>, areas: Map<string, CachedArea>): CourierAreaStatus | null {
  let best: { id: string; state: AreaState } | null = null;
  for (const [id, state] of states) {
    if (state.changedAt === null || !areas.has(id)) continue;
    if (
      !best ||
      (state.inside && !best.state.inside) ||
      (state.inside === best.state.inside && state.changedAt > best.state.changedAt!)
    ) {
      best = { id, state };
    }
  }
  if (!best) return null;
  return {
    geofenceId: best.id,
    areaName: areas.get(best.id)!.name,
    type: best.state.inside ? 'enter' : 'exit',
    at: new Date(best.state.changedAt!).toISOString(),
  };
}
