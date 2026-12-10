import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import {
  LOCATION_RULES,
  type LocationBatch,
  type LocationBatchResponse,
  type LocationUpdateEvent,
} from '@gps/shared';
import { eq, sql } from 'drizzle-orm';
import type { PgInsertValue } from 'drizzle-orm/pg-core';
import type { AuthUser } from '../auth/auth.types';
import type { Database } from '../db/client';
import { DB } from '../db/db.module';
import { devices, locations } from '../db/schema';
import { AreaTracker } from '../geofences/area-tracker.service';
import { LiveStore } from '../live/live-store.service';
import { type ScreenedPoint, screenPoints } from './screen-points';

/** devices.last_seen_at cukup diperbarui sekali per menit. */
const DEVICE_SEEN_WRITE_INTERVAL_S = 60;

@Injectable()
export class LocationsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly live: LiveStore,
    private readonly areas: AreaTracker,
  ) {}

  /** B-01 + B-03: validasi batch, simpan riwayat, perbarui posisi live. */
  async ingest(auth: AuthUser, batch: LocationBatch): Promise<LocationBatchResponse> {
    if (!auth.deviceId) throw new ForbiddenException('Token tidak berasal dari perangkat kurir');
    const now = Date.now();

    const last = await this.live.getLast(auth.id);
    const previous = last ? { lat: last.lat, lng: last.lng, accuracy: last.accuracy, recordedAtMs: last.ts } : null;
    const { accepted, rejected } = screenPoints(batch.points, { now, previous });

    let inserted = 0;
    if (accepted.length > 0) {
      const rows = await this.db
        .insert(locations)
        .values(accepted.map((a) => toRow(a, auth.id, auth.deviceId!)))
        .onConflictDoNothing({ target: [locations.deviceId, locations.recordedAt] })
        .returning({ recordedAt: locations.recordedAt });
      inserted = rows.length;
    }

    // Posisi live hanya dari titik cukup akurat (NFR: akurasi > 50 m tidak tampil di peta).
    const newestLive = [...accepted].reverse().find((a) => a.point.accuracy <= LOCATION_RULES.maxLiveAccuracyM);
    if (newestLive) await this.live.setLastIfNewer(toEvent(newestLive, auth.id));

    // Deteksi masuk/keluar area (Fase 2, A-05). Titik akurasi buruk disaring di dalamnya.
    await this.areas.process(
      auth.id,
      accepted.map((a) => ({ lat: a.point.lat, lng: a.point.lng, accuracy: a.point.accuracy, at: a.recordedAtMs })),
    );

    await this.live.touchLastSeen(auth.id, now);
    if (await this.live.once(`device:${auth.deviceId}:seen`, DEVICE_SEEN_WRITE_INTERVAL_S)) {
      await this.db.update(devices).set({ lastSeenAt: new Date(now) }).where(eq(devices.id, auth.deviceId));
    }

    return { accepted: inserted, duplicates: accepted.length - inserted, rejected };
  }
}

function toRow(a: ScreenedPoint, userId: string, deviceId: string): PgInsertValue<typeof locations> {
  const p = a.point;
  return {
    userId,
    deviceId,
    // Kolom bertipe geometry(Point, 4326): SRID harus diset eksplisit.
    geom: sql`ST_SetSRID(ST_MakePoint(${p.lng}::double precision, ${p.lat}::double precision), 4326)`,
    accuracy: p.accuracy,
    speed: p.speed,
    heading: p.heading,
    battery: p.battery,
    isMock: p.isMock ?? false,
    recordedAt: new Date(a.recordedAtMs),
  };
}

function toEvent(a: ScreenedPoint, courierId: string): LocationUpdateEvent {
  const p = a.point;
  return {
    courierId,
    lat: p.lat,
    lng: p.lng,
    accuracy: p.accuracy,
    speed: p.speed,
    heading: p.heading,
    battery: p.battery,
    recordedAt: new Date(a.recordedAtMs).toISOString(),
  };
}
