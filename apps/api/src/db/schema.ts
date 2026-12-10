import { sql } from 'drizzle-orm';
import {
  boolean,
  customType,
  geometry,
  index,
  pgEnum,
  pgTable,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { GEOFENCE_EVENT_TYPES, ROLES } from '@gps/shared';

const timestamptz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const userRole = pgEnum('user_role', ROLES);

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    /** Selalu disimpan huruf kecil. */
    email: text('email').notNull(),
    phone: text('phone'),
    passwordHash: text('password_hash').notNull(),
    role: userRole('role').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    /** Persetujuan tracking 24 jam (UU PDP). Null = belum setuju. */
    consentAcceptedAt: timestamptz('consent_accepted_at'),
    consentPolicyVersion: text('consent_policy_version'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('users_email_key').on(t.email), index('users_role_idx').on(t.role)],
);

/** HP kurir. Satu kurir bisa ganti HP; baris lama tetap ada untuk riwayat. */
export const devices = pgTable(
  'devices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** ID instalasi aplikasi, dibuat sekali di HP. */
    installationId: text('installation_id').notNull(),
    model: text('model'),
    androidVersion: text('android_version'),
    appVersion: text('app_version'),
    fcmToken: text('fcm_token'),
    lastSeenAt: timestamptz('last_seen_at'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('devices_user_installation_key').on(t.userId, t.installationId)],
);

/**
 * Sesi login = satu refresh token (disimpan sebagai hash SHA-256).
 * Token dirotasi tiap refresh; token lama ditandai revoked dan menunjuk ke penggantinya.
 */
export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deviceId: uuid('device_id').references(() => devices.id, { onDelete: 'set null' }),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamptz('expires_at').notNull(),
    revokedAt: timestamptz('revoked_at'),
    replacedBy: uuid('replaced_by'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('sessions_token_hash_key').on(t.tokenHash),
    index('sessions_user_idx').on(t.userId),
  ],
);

/**
 * Riwayat lokasi. Dijadikan hypertable TimescaleDB (chunk per hari, kompresi > 7 hari)
 * lewat migrasi kustom, sehingga tidak punya primary key tunggal dan tanpa foreign key
 * agar ingest tetap ringan.
 */
export const locations = pgTable(
  'locations',
  {
    deviceId: uuid('device_id').notNull(),
    userId: uuid('user_id').notNull(),
    geom: geometry('geom', { type: 'point', mode: 'xy', srid: 4326 }).notNull(),
    accuracy: real('accuracy').notNull(),
    speed: real('speed'),
    heading: real('heading'),
    battery: smallint('battery'),
    isMock: boolean('is_mock').notNull().default(false),
    recordedAt: timestamptz('recorded_at').notNull(),
    receivedAt: timestamptz('received_at').notNull().defaultNow(),
  },
  (t) => [
    // Kunci dedup untuk titik yang dikirim ulang dari antrian offline.
    uniqueIndex('locations_device_recorded_key').on(t.deviceId, t.recordedAt),
    index('locations_user_recorded_idx').on(t.userId, sql`${t.recordedAt} DESC`),
  ],
);

/**
 * geometry(Polygon, 4326). Ditulis lewat ST_GeomFromGeoJSON dan dibaca lewat ST_AsGeoJSON,
 * jadi nilai mentahnya tidak pernah dipakai langsung di kode.
 */
const polygon4326 = customType<{ data: string; driverData: string }>({
  dataType: () => 'geometry(Polygon, 4326)',
});

export const geofenceEventType = pgEnum('geofence_event_type', GEOFENCE_EVENT_TYPES);

/** Area poligon yang digambar admin (Fase 2, A-01..A-04). */
export const geofences = pgTable(
  'geofences',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    color: text('color').notNull(),
    area: polygon4326('area').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at').notNull().defaultNow(),
  },
  (t) => [index('geofences_area_gist').using('gist', t.area)],
);

/**
 * Riwayat masuk/keluar area (A-07). Tanpa foreign key ke geofences dan dengan salinan
 * nama area, agar event lama tetap tersimpan setelah area dihapus.
 */
export const geofenceEvents = pgTable(
  'geofence_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    courierId: uuid('courier_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    geofenceId: uuid('geofence_id').notNull(),
    geofenceName: text('geofence_name').notNull(),
    type: geofenceEventType('type').notNull(),
    lat: real('lat').notNull(),
    lng: real('lng').notNull(),
    occurredAt: timestamptz('occurred_at').notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (t) => [
    index('geofence_events_courier_idx').on(t.courierId, sql`${t.occurredAt} DESC`),
    index('geofence_events_geofence_idx').on(t.geofenceId, sql`${t.occurredAt} DESC`),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type DeviceRow = typeof devices.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
