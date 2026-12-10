# GPS Tracking Kurir

Sistem pelacakan kurir realtime: aplikasi Android mengirim lokasi GPS tiap 5 detik, dan dashboard web menampilkan posisi semua kurir di peta secara live. Spesifikasi lengkap ada di [PRD/](PRD/).

## Struktur monorepo

| Folder | Isi | Stack |
|---|---|---|
| [apps/api](apps/api) | Backend: auth, ingest lokasi, realtime gateway | NestJS 12, Drizzle, PostgreSQL + PostGIS + TimescaleDB, Redis |
| [apps/web](apps/web) | Dashboard admin | Next.js 16, Tailwind, shadcn/ui |
| [apps/mobile](apps/mobile) | Aplikasi kurir (Android saja) | Expo SDK 58 (development build), Expo Router |
| [packages/shared](packages/shared) | Skema Zod, tipe, dan konstanta bersama | Zod 4 |

Tooling: pnpm workspaces + Turborepo. CI di [.github/workflows/ci.yml](.github/workflows/ci.yml).

## Menjalankan secara lokal

Prasyarat: Node 22+ (disarankan 24), pnpm 12, dan Docker.

```bash
pnpm install

# 1. Database dan Redis
pnpm infra:up

# 2. Konfigurasi
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
cp apps/mobile/.env.example apps/mobile/.env

# 3. Migrasi dan akun awal (admin@example.com / admin12345, kurir@example.com / kurir12345)
pnpm build --filter @gps/shared
pnpm db:migrate
pnpm db:seed

# 4. Jalankan api (port 3000) dan web (port 3001)
pnpm dev --filter @gps/api --filter @gps/web
```

Buka http://localhost:3001 lalu login sebagai admin.

**Aplikasi mobile** membutuhkan development build karena memakai modul native, sehingga Expo Go tidak bisa dipakai. Dengan Android SDK terpasang, jalankan `pnpm --filter @gps/mobile android`. Alternatifnya, buat build lewat EAS (`npx eas-cli build --profile development --platform android`). Untuk HP fisik, isi `EXPO_PUBLIC_API_URL` dengan IP LAN komputer.

### Perintah lain

```bash
pnpm typecheck        # semua paket
pnpm lint
pnpm test
pnpm db:generate      # buat migrasi baru setelah mengubah apps/api/src/db/schema.ts
API_URL=http://localhost:3000 bash scripts/smoke-auth.sh   # smoke test alur auth
```

## Deploy ke VPS

Stack produksi ada di [deploy/](deploy): PostgreSQL+TimescaleDB, Redis, api, web, dan Caddy (HTTPS otomatis dari Let's Encrypt). Port database dan Redis tidak dibuka ke internet.

```bash
# Di VPS (Ubuntu + Docker), kode di /opt/gps-tracking
cd /opt/gps-tracking/deploy
cp .env.example .env          # isi host dan rahasia acak
docker compose up -d --build  # migrasi berjalan otomatis sebelum api start
docker compose run --rm migrate node dist/db/seed.mjs   # akun awal (sekali)
docker builder prune -af      # bersihkan cache build agar disk tidak penuh
```

Tanpa domain sendiri, host bisa memakai sslip.io, misalnya `191-222-38-62.sslip.io` (web) dan `api.191-222-38-62.sslip.io` (API). Untuk update, kirim ulang kode lalu jalankan `docker compose up -d --build`.

**Aplikasi mobile.** [apps/mobile/eas.json](apps/mobile/eas.json) berisi profil `preview` (APK mandiri untuk dibagikan ke HP uji coba) dan `development` (butuh Metro di laptop), keduanya mengarah ke API di VPS:

```bash
cd apps/mobile
npx eas-cli@latest login
npx eas-cli@latest build --profile preview --platform android
```

## API

| Method | Endpoint | Keterangan |
|---|---|---|
| POST | `/auth/login` | `client: "web"` hanya untuk admin, `client: "mobile"` hanya untuk kurir (wajib menyertakan `device`) |
| POST | `/auth/refresh` | Refresh token dirotasi; token lama yang dipakai ulang setelah 60 detik mencabut semua sesi user |
| POST | `/auth/logout` | Mencabut refresh token |
| POST | `/auth/consent` | Kurir menyetujui kebijakan tracking (UU PDP) |
| GET | `/auth/me` | Profil user + `consentRequired` |
| POST | `/locations/batch` | Kurir mengirim 1–100 titik. Titik tidak wajar dibuang, kiriman ulang dihitung sebagai duplikat |
| GET | `/couriers/live` | Admin. Snapshot semua kurir aktif: online/offline, waktu data terakhir, posisi terakhir |
| GET | `/couriers/:id/history?from=&to=` | Admin. Riwayat rute (ISO 8601, maks. 31 hari, maks. 40.000 titik) |
| GET / POST | `/users` | Admin. Daftar akun (`?role=&q=`) / tambah akun |
| PATCH | `/users/:id` | Admin. Ubah nama/telepon, aktifkan/nonaktifkan (sesi akun nonaktif dicabut) |
| POST | `/users/:id/reset-password` | Admin. Ganti password dan cabut semua sesi akun itu |
| GET / POST | `/geofences` | Admin. Daftar area / buat area (`name`, `color`, `area` GeoJSON Polygon [lng, lat]) |
| PATCH / DELETE | `/geofences/:id` | Admin. Edit bentuk/nama/warna, aktif/nonaktif / hapus (riwayat event tetap ada) |
| GET | `/geofence-events?courierId=&geofenceId=&from=&to=` | Admin. Riwayat masuk/keluar area (maks. 31 hari, maks. 1.000 event) |
| GET | `/places/search?q=&lat=&lng=&zoom=` | Admin. Cari tempat/jalan untuk kotak cari di peta (Photon/OpenStreetMap, di-cache 24 jam di Redis) |
| GET | `/health` | Status database dan Redis |

Realtime lewat Socket.IO namespace `/live` dengan access token admin di `auth.token`:
`location:update` (posisi baru), `courier:status` (online/offline), `courier:area` (kurir masuk/keluar area,
beserta status area terkini) dan `geofence:changed` (area dibuat/diubah/dihapus). `GET /couriers/live` juga
mengembalikan `areaStatus` tiap kurir.

## Catatan desain

- **Skema bersama.** Semua request dan response divalidasi dengan skema Zod dari `@gps/shared`. Di Nest 12, validasinya lewat `@Body({ schema })` dengan `StandardSchemaValidationPipe` global.
- **Riwayat lokasi.** Tabel `locations` adalah hypertable TimescaleDB dengan chunk per hari dan kompresi untuk data lebih tua dari 7 hari. Unique key `(device_id, recorded_at)` membuat pengiriman ulang dari antrian offline idempoten. Kebijakan retensi menunggu keputusan; lihat [apps/api/drizzle/0002_timescale.sql](apps/api/drizzle/0002_timescale.sql).
- **Sesi web.** Refresh token admin disimpan di cookie httpOnly oleh route handler Next (`/api/session/*`), sedangkan access token hanya ada di memori. Refresh antar tab diserialkan dengan Web Locks.
- **Sesi mobile.** Token disimpan di SecureStore, yang dienkripsi dengan Android Keystore (M-01).
- **Tracking di HP.** `startLocationUpdatesAsync` (expo-location) dengan foreground service dan notifikasi permanen. Task-nya didaftarkan di sistem lewat expo-task-manager, sehingga tetap berjalan setelah aplikasi ditutup dan dipulihkan otomatis setelah HP restart (`BOOT_COMPLETED`). Task didefinisikan di [apps/mobile/index.ts](apps/mobile/index.ts) agar tersedia juga di JS context headless.
- **Bergerak vs diam (M-05).** GPS diminta tiap 5 detik. Task menyimpan titik tiap ~5 detik saat bergerak dan heartbeat tiap 60 detik saat diam ([sampling.ts](packages/shared/src/sampling.ts)). Interval GPS tidak bisa diubah saat aplikasi di background, sehingga penghematan saat diam ada di data dan jaringan, bukan di GPS.
- **Antrian offline (M-06).** Titik masuk SQLite dulu, lalu dikirim per batch ≤ 100 pada setiap update lokasi. Unique key `(device_id, recorded_at)` di server membuat kiriman ulang aman.
- **Validasi server (B-01).** Titik dari masa depan, lebih tua dari 7 hari, akurasi > 500 m, atau yang butuh kecepatan > 200 km/jam dibuang ([screen-points.ts](apps/api/src/locations/screen-points.ts)). Titik dengan akurasi 50–500 m tetap disimpan di riwayat tetapi tidak tampil di peta live.
- **Posisi live (B-03).** Posisi terakhir disimpan di Redis `courier:{id}:last` dan event `events:location` dipublish secara atomik lewat skrip Lua; gateway Socket.IO berlangganan event ini dan meneruskannya ke room `admins`, sehingga api bisa dijalankan lebih dari satu instance.
- **Status offline (B-04).** Kurir dianggap offline bila tidak ada data > 2 menit. Detektor di api memeriksa tiap 15 detik dan mengumumkan `courier:status` sekali per kurir. Push FCM untuk membangunkan aplikasi belum dikirim karena butuh project Firebase.
- **Peta.** MapLibre GL dengan peta dasar [OpenFreeMap](https://openfreemap.org) (gratis, tanpa API key, data © OpenStreetMap). Browser admin memanggil api langsung di `PUBLIC_API_URL`.
- **Versi kebijakan privasi.** Disimpan di `PRIVACY_POLICY_VERSION` (`@gps/shared`). Bila teks kebijakan di aplikasi berubah, naikkan versinya dan kurir akan diminta menyetujui ulang.

- **Area & deteksi kedatangan.** Area aktif disimpan di memori api dan dimuat ulang lewat Redis `events:geofence`, jadi tidak ada query database per titik GPS. Setiap batch lokasi dicek dengan point-in-polygon (didahului cek bounding box); status masuk/keluar baru berubah setelah 2 titik berturut-turut dengan akurasi ≤ 50 m, agar tidak berkedip di tepi area. Pengecualian: titik dengan akurasi ≤ 20 m yang jaraknya ke garis tepi lebih dari 2× akurasi (minimal 10 m) langsung mengubah status, sehingga kurir yang diam (heartbeat 60 detik) tidak perlu menunggu 1–2 menit. Status per area disimpan di hash Redis `courier:{id}:areas`, event dicatat di tabel `geofence_events` dengan waktu titik GPS (bukan waktu diterima). Area digambar di web dengan Terra Draw; garis yang saling memotong ditolak di web, di skema Zod, dan oleh `ST_IsValid` PostGIS. Aplikasi Android tidak perlu diubah.

## Roadmap

- [x] **Fase 1 — Fondasi:** monorepo, CI, auth, skema DB, kerangka UI web dan mobile
- [x] **Fase 2 — Tracking mobile:** izin lokasi, foreground service, auto-start setelah boot, antrian SQLite, `POST /locations/batch`
- [x] **Fase 3 — Dashboard realtime:** Socket.IO + Redis, peta MapLibre, jejak 30 menit, riwayat + playback, kelola akun, status offline
  - [ ] Push FCM saat kurir offline (B-04), menunggu project Firebase
- [x] **Area poligon & deteksi kedatangan (PRD Fase 2):** gambar dan kelola area di peta, status "Sudah sampai di Area X" / "Meninggalkan Area X" realtime, toast kedatangan, riwayat masuk/keluar
- [ ] **Fase 4 — Uji dan rilis:** uji di banyak merek HP, uji beban 500 perangkat, deployment VPS (Nginx, Let's Encrypt, backup)
