import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { openRing, type Polygon, REDIS_KEYS, ringBBox } from '@gps/shared';
import { eq, sql } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import type { Database } from '../db/client';
import { DB } from '../db/db.module';
import { geofences } from '../db/schema';
import { REDIS } from '../redis/redis.module';
import type { CachedArea } from './area-state';

/**
 * Area aktif di memori, agar pengecekan titik GPS tidak butuh query database (A-05).
 * Dimuat ulang saat ada pesan di channel geofence (area dibuat/diubah/dihapus), sehingga
 * semua instance api ikut terbarui tanpa restart.
 */
@Injectable()
export class GeofenceCache implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GeofenceCache.name);
  private subscriber?: Redis;
  private areas: CachedArea[] = [];
  private byId = new Map<string, CachedArea>();

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async onModuleInit() {
    await this.reload();
    this.subscriber = this.redis.duplicate();
    this.subscriber.on('message', () => {
      this.reload().catch((err: unknown) => this.logger.error(`Gagal memuat ulang area: ${String(err)}`));
    });
    await this.subscriber.subscribe(REDIS_KEYS.geofenceChannel);
  }

  async onModuleDestroy() {
    await this.subscriber?.quit();
  }

  list(): CachedArea[] {
    return this.areas;
  }

  map(): Map<string, CachedArea> {
    return this.byId;
  }

  async reload(): Promise<void> {
    const rows = await this.db
      .select({ id: geofences.id, name: geofences.name, area: sql<string>`ST_AsGeoJSON(${geofences.area})` })
      .from(geofences)
      .where(eq(geofences.isActive, true));
    this.areas = rows.map((r) => {
      const ring = openRing((JSON.parse(r.area) as Polygon).coordinates[0]!);
      return { id: r.id, name: r.name, ring, bbox: ringBBox(ring) };
    });
    this.byId = new Map(this.areas.map((a) => [a.id, a]));
  }
}
