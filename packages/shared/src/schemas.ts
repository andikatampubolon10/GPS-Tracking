import { z } from 'zod';
import { CLIENTS, ROLES, TRACKING } from './constants';

const isoDateTime = z.iso.datetime({ offset: true });

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

/** Info HP kurir, dikirim saat login dari mobile. Satu kurir bisa ganti HP. */
export const deviceInfoSchema = z.object({
  /** ID instalasi aplikasi yang stabil (dibuat sekali saat install). */
  installationId: z.string().min(8).max(128),
  model: z.string().max(120).optional(),
  androidVersion: z.string().max(40).optional(),
  appVersion: z.string().max(40).optional(),
  fcmToken: z.string().max(4096).optional(),
});
export type DeviceInfo = z.infer<typeof deviceInfoSchema>;

export const loginRequestSchema = z
  .object({
    email: z.email().max(254),
    password: z.string().min(1).max(256),
    client: z.enum(CLIENTS),
    device: deviceInfoSchema.optional(),
  })
  .refine((v) => v.client !== 'mobile' || v.device !== undefined, {
    message: 'device wajib diisi untuk login dari mobile',
    path: ['device'],
  });
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const refreshRequestSchema = z.object({
  refreshToken: z.string().min(1),
});
export type RefreshRequest = z.infer<typeof refreshRequestSchema>;

export const logoutRequestSchema = refreshRequestSchema;
export type LogoutRequest = z.infer<typeof logoutRequestSchema>;

/** Persetujuan tracking oleh kurir (UU PDP), dicatat saat login pertama. */
export const consentRequestSchema = z.object({
  policyVersion: z.string().min(1).max(40),
});
export type ConsentRequest = z.infer<typeof consentRequestSchema>;

export const userSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.email(),
  phone: z.string().nullable(),
  role: z.enum(ROLES),
  isActive: z.boolean(),
  consentAcceptedAt: isoDateTime.nullable(),
  createdAt: isoDateTime,
});
export type User = z.infer<typeof userSchema>;

export const authTokensSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  /** Waktu kedaluwarsa access token. */
  accessTokenExpiresAt: isoDateTime,
});
export type AuthTokens = z.infer<typeof authTokensSchema>;

export const loginResponseSchema = authTokensSchema.extend({
  user: userSchema,
  /** true bila kurir belum menyetujui kebijakan tracking. */
  consentRequired: z.boolean(),
});
export type LoginResponse = z.infer<typeof loginResponseSchema>;

// ---------------------------------------------------------------------------
// Kelola akun (W-06)
// ---------------------------------------------------------------------------

const passwordSchema = z.string().min(8).max(128);

export const createUserSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.email().max(254),
  phone: z.string().trim().max(30).optional(),
  password: passwordSchema,
  role: z.enum(ROLES),
});
export type CreateUserRequest = z.infer<typeof createUserSchema>;

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    phone: z.string().trim().max(30).nullable(),
    isActive: z.boolean(),
  })
  .partial();
export type UpdateUserRequest = z.infer<typeof updateUserSchema>;

export const resetPasswordSchema = z.object({ password: passwordSchema });
export type ResetPasswordRequest = z.infer<typeof resetPasswordSchema>;

export const listUsersQuerySchema = z.object({
  role: z.enum(ROLES).optional(),
  q: z.string().trim().max(120).optional(),
});

export const userIdParamSchema = z.object({ id: z.uuid() });
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

// ---------------------------------------------------------------------------
// Lokasi (M-08, B-01)
// ---------------------------------------------------------------------------

export const locationPointSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  /** Akurasi horizontal (meter). */
  accuracy: z.number().nonnegative(),
  /** Kecepatan (m/s); null bila HP tidak memberikan. */
  speed: z.number().nonnegative().nullable(),
  /** Arah (derajat 0–360); null bila tidak tersedia. */
  heading: z.number().min(0).max(360).nullable(),
  /** Persentase baterai 0–100. */
  battery: z.number().int().min(0).max(100).nullable(),
  /** Timestamp saat titik diambil di HP. */
  recordedAt: isoDateTime,
  /** Lokasi palsu terdeteksi (M-09, P1). */
  isMock: z.boolean().optional(),
});
export type LocationPoint = z.infer<typeof locationPointSchema>;

export const locationBatchSchema = z.object({
  points: z.array(locationPointSchema).min(1).max(TRACKING.maxBatchSize),
});
export type LocationBatch = z.infer<typeof locationBatchSchema>;

export const REJECT_REASONS = [
  'low_accuracy',
  'implausible_speed',
  'future_timestamp',
  'too_old',
] as const;
export type RejectReason = (typeof REJECT_REASONS)[number];

export const locationBatchResponseSchema = z.object({
  /** Titik baru yang tersimpan. */
  accepted: z.number().int(),
  /** Titik yang sudah pernah diterima (kirim ulang dari antrian). */
  duplicates: z.number().int(),
  /** Titik yang dibuang karena tidak masuk akal. */
  rejected: z.array(z.object({ index: z.number().int(), reason: z.enum(REJECT_REASONS) })),
});
export type LocationBatchResponse = z.infer<typeof locationBatchResponseSchema>;

// ---------------------------------------------------------------------------
// Dashboard (W-02..W-05, B-02)
// ---------------------------------------------------------------------------

/** Posisi terakhir kurir yang cukup akurat untuk ditampilkan di peta. */
export const livePositionSchema = z.object({
  lat: z.number(),
  lng: z.number(),
  accuracy: z.number(),
  speed: z.number().nullable(),
  heading: z.number().nullable(),
  battery: z.number().nullable(),
  recordedAt: isoDateTime,
});
export type LivePosition = z.infer<typeof livePositionSchema>;

/** Satu baris di panel kurir (W-03); `position` null bila kurir belum pernah mengirim lokasi. */
export const liveCourierSchema = z.object({
  courierId: z.uuid(),
  name: z.string(),
  phone: z.string().nullable(),
  online: z.boolean(),
  /** Kapan data terakhir diterima server (termasuk titik yang tidak tampil di peta). */
  lastSeenAt: isoDateTime.nullable(),
  position: livePositionSchema.nullable(),
});
export type LiveCourier = z.infer<typeof liveCourierSchema>;

export const historyQuerySchema = z
  .object({ from: isoDateTime, to: isoDateTime })
  .refine((v) => Date.parse(v.from) < Date.parse(v.to), {
    message: 'from harus sebelum to',
    path: ['to'],
  })
  .refine((v) => Date.parse(v.to) - Date.parse(v.from) <= 31 * 24 * 60 * 60_000, {
    message: 'rentang maksimum 31 hari',
    path: ['to'],
  });
export type HistoryQuery = z.infer<typeof historyQuerySchema>;

export const historyPointSchema = locationPointSchema.pick({
  lat: true,
  lng: true,
  accuracy: true,
  speed: true,
  heading: true,
  battery: true,
  recordedAt: true,
});
export type HistoryPoint = z.infer<typeof historyPointSchema>;

export const historyResponseSchema = z.object({
  points: z.array(historyPointSchema),
  /** true bila titik dipotong pada MAX_HISTORY_POINTS; persempit rentang waktunya. */
  truncated: z.boolean(),
});
export type HistoryResponse = z.infer<typeof historyResponseSchema>;

/** Payload event `location:update` (server → web). */
export const locationUpdateEventSchema = livePositionSchema.extend({ courierId: z.uuid() });
export type LocationUpdateEvent = z.infer<typeof locationUpdateEventSchema>;

/** Payload event `courier:status` (server → web). */
export const courierStatusEventSchema = z.object({
  courierId: z.uuid(),
  status: z.enum(['online', 'offline']),
  lastSeenAt: isoDateTime,
});
export type CourierStatusEvent = z.infer<typeof courierStatusEventSchema>;
