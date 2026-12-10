import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  type HistoryQuery,
  type HistoryResponse,
  type LiveCourier,
  LOCATION_RULES,
  MAX_HISTORY_POINTS,
  OFFLINE_AFTER_MS,
} from '@gps/shared';
import { and, asc, eq, gte, lt, lte, sql } from 'drizzle-orm';
import type { Database } from '../db/client';
import { DB } from '../db/db.module';
import { locations, users } from '../db/schema';
import { AreaTracker } from '../geofences/area-tracker.service';
import { LiveStore } from '../live/live-store.service';

@Injectable()
export class CouriersService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly liveStore: LiveStore,
    private readonly areas: AreaTracker,
  ) {}

  /** Snapshot awal dashboard (W-02, W-03): semua kurir aktif beserta posisi terakhir dari Redis. */
  async snapshot(now = Date.now()): Promise<LiveCourier[]> {
    const rows = await this.db
      .select({ id: users.id, name: users.name, phone: users.phone })
      .from(users)
      .where(and(eq(users.role, 'courier'), eq(users.isActive, true)))
      .orderBy(asc(users.name));

    const ids = rows.map((r) => r.id);
    const [live, areaStatus] = await Promise.all([this.liveStore.getMany(ids), this.areas.statusMany(ids)]);
    return rows.map((r) => {
      const entry = live.get(r.id);
      const lastSeen = entry?.lastSeen ?? null;
      return {
        courierId: r.id,
        name: r.name,
        phone: r.phone,
        online: lastSeen !== null && now - lastSeen <= OFFLINE_AFTER_MS,
        lastSeenAt: lastSeen === null ? null : new Date(lastSeen).toISOString(),
        position: entry?.position ?? null,
        areaStatus: areaStatus.get(r.id) ?? null,
      };
    });
  }

  /**
   * Riwayat rute untuk jejak 30 menit (W-04) dan playback (W-05), urut waktu. Hanya titik
   * dengan akurasi ≤ 50 m, sama seperti peta live: titik dari WiFi/BTS saat di dalam gedung
   * bisa meleset ratusan meter dan membuat garis rute melompat. Titiknya tetap tersimpan.
   */
  async history(courierId: string, query: HistoryQuery): Promise<HistoryResponse> {
    const [courier] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, courierId), eq(users.role, 'courier')))
      .limit(1);
    if (!courier) throw new NotFoundException('Kurir tidak ditemukan');

    const rows = await this.db
      .select({
        lat: sql<number>`ST_Y(${locations.geom})`,
        lng: sql<number>`ST_X(${locations.geom})`,
        accuracy: locations.accuracy,
        speed: locations.speed,
        heading: locations.heading,
        battery: locations.battery,
        recordedAt: locations.recordedAt,
      })
      .from(locations)
      .where(
        and(
          eq(locations.userId, courierId),
          gte(locations.recordedAt, new Date(query.from)),
          lt(locations.recordedAt, new Date(query.to)),
          lte(locations.accuracy, LOCATION_RULES.maxLiveAccuracyM),
        ),
      )
      .orderBy(asc(locations.recordedAt))
      .limit(MAX_HISTORY_POINTS + 1);

    const truncated = rows.length > MAX_HISTORY_POINTS;
    return {
      truncated,
      points: rows.slice(0, MAX_HISTORY_POINTS).map((r) => ({
        lat: Number(r.lat),
        lng: Number(r.lng),
        accuracy: r.accuracy,
        speed: r.speed,
        heading: r.heading,
        battery: r.battery,
        recordedAt: r.recordedAt.toISOString(),
      })),
    };
  }
}
