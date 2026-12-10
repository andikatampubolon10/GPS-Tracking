#!/usr/bin/env node
/**
 * Penilai uji sinyal hilang (PRD Fase 3, No. 4) dari data di server deploy.
 *
 * Membaca titik satu kurir dalam rentang waktu langsung dari database VPS (lewat SSH),
 * lalu menghitung:
 *   - titik yang datang dari antrian offline (received_at jauh setelah recorded_at),
 *   - celah jejak saat bergerak (> 15 detik) = "bolong", dari titik yang tampil di Riwayat web,
 *   - lama antrian habis setelah sinyal kembali (sampai titik terakhir antrian diterima server).
 *
 * Pakai:
 *   node scripts/offline-check.mjs --email kurir1@gps.local \
 *     --from "2026-12-11 09:00" --to "2026-12-11 09:30" [--online "2026-12-11 09:20:05"]
 *
 * Waktu tanpa zona dibaca sebagai WIB. --online = jam sinyal dinyalakan lagi (dicatat penguji);
 * tanpa itu, dipakai waktu titik antrian pertama diterima server.
 * Env: SSH_HOST (default gps-vps), PG_CONTAINER (default gps-tracking-postgres-1).
 */
import { spawnSync } from 'node:child_process';

const SSH_HOST = process.env.SSH_HOST ?? 'gps-vps';
const PG_CONTAINER = process.env.PG_CONTAINER ?? 'gps-tracking-postgres-1';

/** Batas penilaian, sama dengan PRD Fase 3. */
const MAX_GAP_MOVING_S = 15;
/** Heartbeat diam 60 detik; celah lebih dari ini bolong walau kurir diam. */
const MAX_GAP_ANY_S = 75;
/** Kecepatan rata-rata di celah yang dianggap bergerak (m/s), sama dengan ambang aplikasi. */
const MOVING_MPS = 0.6;
/** Titik dianggap berasal dari antrian bila diterima server lebih lambat dari ini. */
const QUEUED_DELAY_S = 30;
/** Riwayat web hanya menampilkan titik dengan akurasi sebaik ini (LOCATION_RULES.maxLiveAccuracyM). */
const MAX_SHOWN_ACCURACY_M = 50;

const args = parseArgs(process.argv.slice(2));
if (!args.email || !args.from || !args.to) {
  console.error('Wajib: --email, --from, --to. Lihat komentar di atas skrip.');
  process.exit(1);
}
const from = parseTime(args.from);
const to = parseTime(args.to);
const online = args.online ? parseTime(args.online) : null;

const sql = `
SELECT d.id, coalesce(d.model, ''), coalesce(d.android_version, ''),
       (extract(epoch FROM l.recorded_at) * 1000)::bigint,
       (extract(epoch FROM l.received_at) * 1000)::bigint,
       ST_Y(l.geom), ST_X(l.geom), l.accuracy, coalesce(l.speed, -1)
FROM locations l
JOIN users u ON u.id = l.user_id
JOIN devices d ON d.id = l.device_id
WHERE u.email = '${args.email.replace(/'/g, "''")}'
  AND l.recorded_at >= to_timestamp(${from / 1000})
  AND l.recorded_at <  to_timestamp(${to / 1000})
ORDER BY d.id, l.recorded_at;`;

const res = spawnSync(
  'ssh',
  ['-o', 'BatchMode=yes', SSH_HOST, `docker exec -i ${PG_CONTAINER} psql -U gps -d gps -At -F '|' -v ON_ERROR_STOP=1`],
  { input: sql, encoding: 'utf8' },
);
if (res.status !== 0) {
  console.error(res.stderr || res.error?.message);
  process.exit(1);
}

const byDevice = new Map();
for (const line of res.stdout.trim().split('\n').filter(Boolean)) {
  const [id, model, android, rec, recv, lat, lng, acc, speed] = line.split('|');
  if (!byDevice.has(id)) byDevice.set(id, { label: [model || id.slice(0, 8), android && `Android ${android}`].filter(Boolean).join(', '), points: [] });
  byDevice.get(id).points.push({
    rec: Number(rec), recv: Number(recv), lat: Number(lat), lng: Number(lng),
    acc: Number(acc), speed: Number(speed) < 0 ? null : Number(speed),
  });
}

console.log(`Kurir ${args.email}, ${wib(from)} s.d. ${wib(to)} WIB`);
if (byDevice.size === 0) {
  console.log('Tidak ada titik di rentang ini.');
  process.exit(0);
}
for (const { label, points } of byDevice.values()) report(label, points);

function report(label, pts) {
  const queued = pts.filter((p) => p.recv - p.rec > QUEUED_DELAY_S * 1000);
  // Celah dinilai dari titik yang tampil di Riwayat web (akurasi <= 50 m).
  const shown = pts.filter((p) => p.acc <= MAX_SHOWN_ACCURACY_M);
  const gaps = [];
  for (let i = 1; i < shown.length; i++) {
    const s = (shown[i].rec - shown[i - 1].rec) / 1000;
    if (s <= MAX_GAP_MOVING_S) continue;
    const mps = distance(shown[i - 1], shown[i]) / s;
    if (mps >= MOVING_MPS || s > MAX_GAP_ANY_S) gaps.push({ at: shown[i - 1].rec, s, mps });
  }

  console.log(`\nPerangkat: ${label}`);
  console.log(`  Titik masuk          : ${pts.length} (${wib(pts[0].rec)}–${wib(pts.at(-1).rec)}), tampil di Riwayat ${shown.length}`);
  if (queued.length > 0) {
    const firstRecv = Math.min(...queued.map((p) => p.recv));
    const lastRecv = Math.max(...queued.map((p) => p.recv));
    const start = online ?? firstRecv;
    console.log(`  Dari antrian offline : ${queued.length} titik, direkam ${wib(queued[0].rec)}–${wib(queued.at(-1).rec)}`);
    console.log(`  Antrian mulai masuk  : ${wib(firstRecv)}${online ? ` (${sec(firstRecv - online)} setelah sinyal kembali ${wib(online)})` : ''}`);
    console.log(`  Antrian habis        : ${wib(lastRecv)}, ${sec(lastRecv - start)} ${online ? 'setelah sinyal kembali' : 'setelah titik antrian pertama masuk'}`);
  } else {
    console.log('  Dari antrian offline : 0 titik (tidak ada titik yang tertunda > 30 detik)');
  }
  if (gaps.length === 0) {
    console.log(`  Celah > ${MAX_GAP_MOVING_S} detik     : tidak ada saat bergerak`);
    console.log('  Hasil                : UTUH');
  } else {
    console.log(`  Celah > ${MAX_GAP_MOVING_S} detik     : ${gaps.length}`);
    for (const g of gaps) {
      console.log(`    - ${wib(g.at)}, ${sec(g.s * 1000)}, ${g.mps >= MOVING_MPS ? `bergerak ±${(g.mps * 3.6).toFixed(0)} km/jam` : 'lebih dari heartbeat diam'}`);
    }
    const total = gaps.reduce((a, g) => a + g.s, 0);
    console.log(`  Hasil                : BOLONG, total ${sec(total * 1000)}`);
  }
}

function parseArgs(list) {
  const out = {};
  for (let i = 0; i < list.length; i += 2) out[list[i].replace(/^--/, '')] = list[i + 1];
  return out;
}

function parseTime(s) {
  const iso = s.trim().replace(' ', 'T');
  const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}+07:00`);
  if (Number.isNaN(t)) throw new Error(`Waktu tidak dikenali: ${s}`);
  return t;
}

function wib(ms) {
  return new Date(ms + 7 * 3600_000).toISOString().slice(11, 19);
}

function sec(ms) {
  const s = Math.round(ms / 1000);
  return s < 120 ? `${s} detik` : `${Math.floor(s / 60)} menit ${s % 60} detik`;
}

function distance(a, b) {
  const r = 6_371_000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}
