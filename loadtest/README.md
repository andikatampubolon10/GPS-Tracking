# Uji beban (PRD Fase 3)

Mengukur beban server saat 50 HP kurir mengirim lokasi bersamaan, dengan sumber daya yang dibatasi seperti VPS produksi (2 vCPU). Tidak menyentuh database development atau produksi: stack ini punya project Docker sendiri (`gps-loadtest`) dan volume sendiri.

## Menjalankan

Butuh Docker Desktop dan Node 24. Dari root repo:

```bash
bash loadtest/run.sh                # uji penuh: lonjakan + 30 menit kirim rutin
DURATION=1m bash loadtest/run.sh    # uji coba singkat
```

Hasil ada di `loadtest/results/n<jumlah HP>/summary.md`. File mentahnya ada di folder yang sama: `stats.csv`, `k6-*.json`, `latency.json`, `db.csv`, dan `metrics.json`.

Stress test (mencari batas sistem), tiap level memakai database baru:

```bash
cd loadtest
for n in 50 100 200 500; do DEVICES=$n DURATION=10m bash run.sh; done
node scripts/compare.mjs 50 100 200 500   # → results/stress.md

# Laporan ringkas untuk atasan (HTML → PDF lewat Chrome headless)
node scripts/capacity-report.mjs 50 100 200 500   # → results/laporan-kapasitas.html
"/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --no-pdf-header-footer \
  --print-to-pdf="$(cygpath -w "$PWD/results")\\Laporan Uji Kapasitas Server GPS Tracking.pdf" \
  "file:///$(cygpath -m "$PWD/results/laporan-kapasitas.html")"
```

Untuk membersihkan stack: `cd loadtest && docker compose down -v`.

## Yang terjadi saat `run.sh` dijalankan

1. Stack dibangun: postgres (TimescaleDB), redis, api, dan caddy.
   - Image api dibangun dari Dockerfile yang sama dengan produksi.
   - Keempat service dipasang ke CPU 0 dan 1 (`cpuset`), jadi bersama-sama hanya punya 2 vCPU.
   - Batas memori per container sama dengan `deploy/docker-compose.yml`.
2. `scripts/prepare.mjs` menyiapkan data uji:
   - Membuat 50 akun kurir dan login dari 50 "HP".
   - Membuat 20 area poligon aktif. Tiap area dilewati rute satu HP, jadi deteksi area Fase 2 ikut terbebani.
3. Skenario lonjakan:
   - 50 HP online bersamaan, masing-masing mengirim antrian 100 titik.
   - Ini meniru semua kurir yang dapat sinyal lagi pada saat yang sama.
4. Skenario rutin, selama `DURATION`:
   - 35 HP bergerak dan mengirim 1 titik tiap 5 detik. 15 HP diam dan mengirim heartbeat tiap 60 detik. Ini sama dengan perilaku aplikasi Android sekarang.
   - `scripts/latency.mjs` membuka 3 koneksi dashboard admin dan mengukur jeda dari titik diambil sampai tampil di web.
5. Selama uji berjalan, `docker stats` dicatat kira-kira tiap 3 detik.
6. Di akhir, ukuran tabel lokasi diukur sebelum dan sesudah kompresi TimescaleDB, lalu dikalikan ke angka per hari.

## Catatan metode

- **Batasan 2 vCPU:** `cpuset` membatasi jumlah core, bukan jenis core. Core laptop umumnya lebih cepat daripada vCPU VPS murah, jadi hasil ini sedikit optimistis. Konfirmasi akhirnya tetap di VPS sungguhan.
- **Login lewat port 3300:**
  - Login dibatasi 10 kali per menit per IP. Di lapangan tiap HP punya IP sendiri.
  - Karena itu `prepare.mjs` login langsung ke api lewat port 3300, dengan `X-Forwarded-For` yang berbeda untuk tiap HP.
  - Kiriman lokasi tetap lewat Caddy, sama seperti di produksi.
- **Masa berlaku token:**
  - Di stack uji, token akses berlaku 2 jam supaya tidak kedaluwarsa di tengah uji.
  - Di produksi, HP me-refresh token tiap 15 menit, tetapi bebannya diabaikan dalam uji ini (sekitar 3–4 request per menit untuk 50 HP).
- **Rute simulasi:**
  - Posisi tiap HP dihitung dari waktu (`k6/route.mjs`), jadi titik dari skenario mana pun selalu lolos cek kecepatan wajar.
  - Akurasinya 5–20 m, seperti GPS di luar ruangan.
- **Ukuran per kiriman:** byte yang dihitung k6 adalah HTTP tanpa TLS. Untuk estimasi kuota HP, tambahkan overhead TLS dan TCP.

## Uji sinyal hilang di HP fisik (No. 4)

`scripts/offline-check.mjs` menilai satu putaran uji dari data di server deploy. Skrip membaca database VPS lewat `ssh gps-vps`, jadi tidak perlu stack Docker lokal.

```bash
node scripts/offline-check.mjs --email kurir1@gps.local \
  --from "2026-12-11 09:00" --to "2026-12-11 09:15" --online "2026-12-11 09:12:05"
```

- Waktu tanpa zona dibaca sebagai WIB. `--online` adalah jam sinyal dinyalakan lagi, dicatat penguji.
- **Titik dari antrian:** titik yang diterima server lebih dari 30 detik setelah direkam.
- **Celah:** jarak antar titik lebih dari 15 detik saat bergerak (rata-rata ≥ 0,6 m/s), atau lebih dari 75 detik kapan pun. Yang dinilai hanya titik yang tampil di Riwayat web (akurasi ≤ 50 m).
- **Antrian habis:** waktu titik antrian terakhir diterima, dihitung sejak `--online`.
- Skenario dan tabel hasil ada di `results/estimasi-teknis.html`. Cetak ke PDF dengan perintah Chrome yang sama seperti laporan kapasitas.
