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
  /** Hash status kurir per area: field = geofenceId, value = JSON status; field `_ts` = titik terakhir yang diproses. */
  courierAreas: (courierId: string) => `courier:${courierId}:areas`,
  /** Channel pub/sub: area dibuat/diubah/dihapus; semua instance memuat ulang cache area. */
  geofenceChannel: 'events:geofence',
  /** Channel pub/sub: kurir masuk/keluar area. */
  areaChannel: 'events:area',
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
    courierArea: 'courier:area',
    geofenceChanged: 'geofence:changed',
  },
} as const;

/**
 * Versi kebijakan privasi tracking yang harus disetujui kurir (UU PDP).
 * Naikkan bila teks kebijakan di aplikasi berubah; kurir akan diminta menyetujui ulang.
 */
export const PRIVACY_POLICY_VERSION = '2026-12';

/** Area poligon dan deteksi kedatangan (Fase 2, A-01..A-11). */
export const GEOFENCE_RULES = {
  /** Status masuk/keluar baru berubah setelah sekian titik berturut-turut (A-06). */
  confirmPoints: 2,
  /**
   * Pengecualian: satu titik sudah cukup bila jelas di dalam/di luar area, yaitu akurasinya
   * ≤ fastMaxAccuracyM dan jaraknya ke garis tepi > max(akurasi × fastEdgeFactor, fastMinEdgeM).
   * Di dekat garis tepi tetap butuh confirmPoints titik agar status tidak berkedip.
   */
  fastMaxAccuracyM: 20,
  fastEdgeFactor: 2,
  fastMinEdgeM: 10,
  /** Titik dengan akurasi lebih buruk dari ini tidak mengubah status area. */
  maxAccuracyM: 50,
  /** Jumlah titik sudut maksimum per area. */
  maxVertices: 500,
  /** Jumlah event maksimum per permintaan riwayat masuk/keluar. */
  maxEventsPerQuery: 1_000,
} as const;

/** Pilihan warna area di dashboard. */
export const GEOFENCE_COLORS = ['#2563eb', '#16a34a', '#dc2626', '#d97706', '#9333ea', '#0891b2', '#db2777', '#4b5563'] as const;

export const GEOFENCE_EVENT_TYPES = ['enter', 'exit'] as const;
export type GeofenceEventType = (typeof GEOFENCE_EVENT_TYPES)[number];
