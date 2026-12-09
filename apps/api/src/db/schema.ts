import { sql } from 'drizzle-orm';
import {
  boolean,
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
import { ROLES } from '@gps/shared';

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

export type UserRow = typeof users.$inferSelect;
export type DeviceRow = typeof devices.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
