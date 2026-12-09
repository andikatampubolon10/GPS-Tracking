/** Role pengguna. Admin memakai dashboard web, kurir memakai aplikasi mobile. */
export const ROLES = ['admin', 'courier'] as const;
export type Role = (typeof ROLES)[number];

/** Aplikasi yang dipakai untuk login. Menentukan role yang boleh masuk (W-01). */
export const CLIENTS = ['web', 'mobile'] as const;
export type Client = (typeof CLIENTS)[number];

export const ROLE_FOR_CLIENT: Record<Client, Role> = {
  web: 'admin',
  mobile: 'courier',
};

/** Parameter tracking di HP (M-05, M-06). Satuan milidetik/meter. */
export const TRACKING = {
  /** Interval ambil lokasi saat bergerak. */
  movingIntervalMs: 5_000,
  /** Heartbeat saat diam (kecepatan ~0). */
  stationaryHeartbeatMs: 60_000,
  /** Kecepatan di bawah ini dianggap diam (m/s, ~2 km/jam). */
  stationarySpeedMps: 0.6,
  /** Jarak minimum antar titik saat bergerak. */
  distanceIntervalM: 10,
  /** Interval kirim batch ke server. */
  batchIntervalMs: 5_000,
  /** Jumlah titik maksimum per request POST /locations/batch. */
  maxBatchSize: 100,
} as const;

/** Aturan validasi titik di server (B-01) dan tampilan peta. */
export const LOCATION_RULES = {
  /** Titik dengan akurasi lebih buruk dari ini tidak ditampilkan di peta live. */
  maxLiveAccuracyM: 50,
  /** Batas atas akurasi yang masih disimpan ke riwayat. */
  maxStoredAccuracyM: 500,
  /** Kecepatan maksimum yang masuk akal (m/s, ~200 km/jam). */
  maxPlausibleSpeedMps: 55,
  /** Titik dengan timestamp lebih dari ini di masa depan ditolak (jam HP tidak sinkron). */
  maxFutureSkewMs: 2 * 60_000,
  /** Titik lebih tua dari ini ditolak (antrian offline maksimum). */
  maxAgeMs: 7 * 24 * 60 * 60_000,
} as const;

/** Kurir dianggap offline bila tidak ada data lebih lama dari ini (B-04). */
export const OFFLINE_AFTER_MS = 2 * 60_000;

/** Jejak yang ditampilkan saat marker diklik (W-04). */
export const RECENT_TRAIL_MS = 30 * 60_000;

/** Kunci Redis. */
export const REDIS_KEYS = {
  courierLast: (courierId: string) => `courier:${courierId}:last`,
  /** Sorted set: member = courierId, score = epoch ms data terakhir. */
  courierLastSeen: 'couriers:last_seen',
  /** Channel pub/sub untuk event lokasi antar instance. */
  locationChannel: 'events:location',
  /** Channel pub/sub untuk perubahan status online/offline kurir. */
  statusChannel: 'events:status',
  /** Batas waktu terakhir yang sudah diperiksa detektor offline (epoch ms). */
  offlineCursor: 'couriers:offline_cursor',
  /** Kunci agar hanya satu instance api yang menjalankan detektor offline per putaran. */
  offlineLock: 'couriers:offline_lock',
} as const;

/** Jumlah titik maksimum dalam satu respons riwayat (~2 hari pada interval 5 detik). */
export const MAX_HISTORY_POINTS = 40_000;

/** Event dan room Socket.IO. */
export const SOCKET = {
  namespace: '/live',
  rooms: { admins: 'admins' },
  events: {
    locationUpdate: 'location:update',
    courierStatus: 'courier:status',
  },
} as const;

/**
 * Versi kebijakan privasi tracking yang harus disetujui kurir (UU PDP).
 * Naikkan bila teks kebijakan di aplikasi berubah; kurir akan diminta menyetujui ulang.
 */
export const PRIVACY_POLICY_VERSION = '2026-12';
