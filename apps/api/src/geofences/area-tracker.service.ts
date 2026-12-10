import { Inject, Injectable } from '@nestjs/common';
import { type CourierAreaEvent, type CourierAreaStatus, REDIS_KEYS } from '@gps/shared';
import type { Redis } from 'ioredis';
import type { Database } from '../db/client';
import { DB } from '../db/db.module';
import { geofenceEvents } from '../db/schema';
import { REDIS } from '../redis/redis.module';
import { type AreaState, areaStatus, type TrackPoint, trackAreas } from './area-state';
import { GeofenceCache } from './geofence-cache.service';

/** Field hash Redis untuk waktu titik terakhir yang sudah diproses. */
const TS_FIELD = '_ts';

/**
 * Status kurir per area (A-05..A-09). Dipanggil saat batch lokasi diterima; status per area
 * disimpan di hash Redis courier:{id}:areas, event masuk/keluar dicatat di database lalu
 * dipublish ke dashboard.
 *
 * Batch dari satu HP dikirim berurutan, jadi baca-ubah-tulis hash tanpa kunci sudah cukup.
 */
@Injectable()
export class AreaTracker {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly cache: GeofenceCache,
  ) {}

  async process(courierId: string, points: TrackPoint[]): Promise<void> {
    const areas = this.cache.list();
    if (areas.length === 0 || points.length === 0) return;

    const key = REDIS_KEYS.courierAreas(courierId);
    const { states, lastTs } = parseHash(await this.redis.hgetall(key));
    const result = trackAreas({ areas, states, lastTs, points });
    if (result.lastTs === lastTs) return;

    const tx = this.redis.multi().hset(key, TS_FIELD, String(result.lastTs));
    for (const id of result.changed) {
      const state = result.states.get(id);
      if (state) tx.hset(key, id, JSON.stringify(state));
      else tx.hdel(key, id);
    }
    await tx.exec();

    if (result.transitions.length === 0) return;

    const rows = await this.db
      .insert(geofenceEvents)
      .values(
        result.transitions.map((t) => ({
          courierId,
          geofenceId: t.geofenceId,
          geofenceName: t.areaName,
          type: t.type,
          lat: t.lat,
          lng: t.lng,
          occurredAt: new Date(t.at),
        })),
      )
      .returning({ id: geofenceEvents.id });
    if (rows.length !== result.transitions.length) return;

    const status = areaStatus(result.states, this.cache.map());
    const pipeline = this.redis.pipeline();
    for (const t of result.transitions) {
      const event: CourierAreaEvent = {
        courierId,
        geofenceId: t.geofenceId,
        areaName: t.areaName,
        type: t.type,
        at: new Date(t.at).toISOString(),
        lat: t.lat,
        lng: t.lng,
        status,
      };
      pipeline.publish(REDIS_KEYS.areaChannel, JSON.stringify(event));
    }
    await pipeline.exec();
  }

  /** Status area beberapa kurir sekaligus (snapshot dashboard). */
  async statusMany(courierIds: string[]): Promise<Map<string, CourierAreaStatus | null>> {
    const result = new Map<string, CourierAreaStatus | null>();
    if (courierIds.length === 0) return result;
    const pipeline = this.redis.pipeline();
    for (const id of courierIds) pipeline.hgetall(REDIS_KEYS.courierAreas(id));
    const replies = (await pipeline.exec()) ?? [];
    const areas = this.cache.map();
    courierIds.forEach((id, i) => {
      const [err, raw] = replies[i] ?? [null, {}];
      result.set(id, err ? null : areaStatus(parseHash(raw as Record<string, string>).states, areas));
    });
    return result;
  }

  /** Area dihapus atau dinonaktifkan: status semua kurir untuk area itu dihapus; event lama tetap ada. */
  async forgetArea(geofenceId: string): Promise<void> {
    const stream = this.redis.scanStream({ match: REDIS_KEYS.courierAreas('*'), count: 200 });
    for await (const keys of stream as AsyncIterable<string[]>) {
      if (keys.length === 0) continue;
      const pipeline = this.redis.pipeline();
      for (const key of keys) pipeline.hdel(key, geofenceId);
      await pipeline.exec();
    }
  }

  /** Hapus semua status area seorang kurir, mis. saat akunnya dinonaktifkan. */
  async forgetCourier(courierId: string): Promise<void> {
    await this.redis.del(REDIS_KEYS.courierAreas(courierId));
  }
}

function parseHash(raw: Record<string, string>): { states: Map<string, AreaState>; lastTs: number } {
  const states = new Map<string, AreaState>();
  let lastTs = 0;
  for (const [field, value] of Object.entries(raw)) {
    if (field === TS_FIELD) {
      lastTs = Number(value) || 0;
      continue;
    }
    try {
      states.set(field, JSON.parse(value) as AreaState);
    } catch {
      // Abaikan nilai rusak; status area itu dihitung ulang dari titik berikutnya.
    }
  }
  return { states, lastTs };
}
