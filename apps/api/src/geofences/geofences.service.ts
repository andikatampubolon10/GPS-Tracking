import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  type CreateGeofenceRequest,
  type Geofence,
  type GeofenceChangedEvent,
  type GeofenceEventsQuery,
  type GeofenceEventsResponse,
  GEOFENCE_RULES,
  type Polygon,
  REDIS_KEYS,
  type UpdateGeofenceRequest,
} from '@gps/shared';
import { and, asc, desc, eq, gte, lt, type SQL, sql } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import type { AuthUser } from '../auth/auth.types';
import type { Database } from '../db/client';
import { DB } from '../db/db.module';
import { geofenceEvents, geofences, users } from '../db/schema';
import { REDIS } from '../redis/redis.module';
import { AreaTracker } from './area-tracker.service';
import { GeofenceCache } from './geofence-cache.service';

const columns = {
  id: geofences.id,
  name: geofences.name,
  color: geofences.color,
  area: sql<string>`ST_AsGeoJSON(${geofences.area})`,
  isActive: geofences.isActive,
  createdAt: geofences.createdAt,
  updatedAt: geofences.updatedAt,
};

interface GeofenceRecord {
  id: string;
  name: string;
  color: string;
  area: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/** Kelola area poligon (A-01..A-04) dan riwayat masuk/keluar (A-11). */
@Injectable()
export class GeofencesService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly cache: GeofenceCache,
    private readonly tracker: AreaTracker,
  ) {}

  async list(): Promise<Geofence[]> {
    const rows = await this.db.select(columns).from(geofences).orderBy(asc(geofences.name));
    return rows.map(toDto);
  }

  async create(auth: AuthUser, body: CreateGeofenceRequest): Promise<Geofence> {
    await this.assertValid(body.area);
    const [row] = await this.db
      .insert(geofences)
      .values({ name: body.name, color: body.color.toLowerCase(), area: toGeometry(body.area), createdBy: auth.id })
      .returning(columns);
    await this.changed({ geofenceId: row!.id, action: 'created' });
    return toDto(row!);
  }

  async update(id: string, body: UpdateGeofenceRequest): Promise<Geofence> {
    if (body.area) await this.assertValid(body.area);
    const [row] = await this.db
      .update(geofences)
      .set({
        ...(body.name !== undefined && { name: body.name }),
        ...(body.color !== undefined && { color: body.color.toLowerCase() }),
        ...(body.area !== undefined && { area: toGeometry(body.area) }),
        ...(body.isActive !== undefined && { isActive: body.isActive }),
        updatedAt: new Date(),
      })
      .where(eq(geofences.id, id))
      .returning(columns);
    if (!row) throw new NotFoundException('Area tidak ditemukan');

    if (body.isActive === false) await this.tracker.forgetArea(id);
    await this.changed({ geofenceId: id, action: 'updated' });
    return toDto(row);
  }

  async remove(id: string): Promise<void> {
    const [row] = await this.db.delete(geofences).where(eq(geofences.id, id)).returning({ id: geofences.id });
    if (!row) throw new NotFoundException('Area tidak ditemukan');
    await this.tracker.forgetArea(id);
    await this.changed({ geofenceId: id, action: 'deleted' });
  }

  async events(query: GeofenceEventsQuery): Promise<GeofenceEventsResponse> {
    const filters: SQL[] = [
      gte(geofenceEvents.occurredAt, new Date(query.from)),
      lt(geofenceEvents.occurredAt, new Date(query.to)),
    ];
    if (query.courierId) filters.push(eq(geofenceEvents.courierId, query.courierId));
    if (query.geofenceId) filters.push(eq(geofenceEvents.geofenceId, query.geofenceId));

    const rows = await this.db
      .select({
        id: geofenceEvents.id,
        courierId: geofenceEvents.courierId,
        courierName: users.name,
        geofenceId: geofenceEvents.geofenceId,
        geofenceName: geofenceEvents.geofenceName,
        type: geofenceEvents.type,
        lat: geofenceEvents.lat,
        lng: geofenceEvents.lng,
        occurredAt: geofenceEvents.occurredAt,
      })
      .from(geofenceEvents)
      .innerJoin(users, eq(users.id, geofenceEvents.courierId))
      .where(and(...filters))
      .orderBy(desc(geofenceEvents.occurredAt))
      .limit(GEOFENCE_RULES.maxEventsPerQuery + 1);

    return {
      truncated: rows.length > GEOFENCE_RULES.maxEventsPerQuery,
      events: rows.slice(0, GEOFENCE_RULES.maxEventsPerQuery).map((r) => ({ ...r, occurredAt: r.occurredAt.toISOString() })),
    };
  }

  /** Validasi akhir oleh PostGIS (A-02), selain validasi skema di shared. */
  private async assertValid(area: Polygon): Promise<void> {
    const result = await this.db.execute<{ valid: boolean; reason: string }>(
      sql`SELECT ST_IsValid(g) AS valid, ST_IsValidReason(g) AS reason FROM (SELECT ST_GeomFromGeoJSON(${JSON.stringify(area)}) AS g) s`,
    );
    const row = result.rows[0];
    if (!row?.valid) throw new BadRequestException(`Bentuk area tidak valid: ${row?.reason ?? 'tidak diketahui'}`);
  }

  /** Muat ulang cache di instance ini, lalu beri tahu instance lain dan dashboard. */
  private async changed(event: GeofenceChangedEvent): Promise<void> {
    await this.cache.reload();
    await this.redis.publish(REDIS_KEYS.geofenceChannel, JSON.stringify(event));
  }
}

function toGeometry(area: Polygon): SQL {
  return sql`ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(area)}), 4326)`;
}

function toDto(r: GeofenceRecord): Geofence {
  const geo = JSON.parse(r.area) as Polygon;
  return {
    id: r.id,
    name: r.name,
    color: r.color,
    area: { type: 'Polygon', coordinates: geo.coordinates },
    isActive: r.isActive,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}
