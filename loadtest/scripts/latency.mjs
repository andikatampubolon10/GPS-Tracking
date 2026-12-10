/**
 * Meniru N dashboard admin yang terbuka selama uji, lalu mengukur jeda realtime:
 * waktu event location:update diterima dikurangi recordedAt titik (saat "HP" mengambil lokasi).
 * k6 dan skrip ini berjalan di mesin yang sama, jadi jamnya sama.
 *
 * Pakai: node latency.mjs [jumlahDashboard=3]   — berhenti dan menulis hasil saat Ctrl+C / SIGTERM,
 * atau saat file results/latency.stop muncul.
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, '..', '..', 'apps', 'web', 'package.json'));
const { io } = require('socket.io-client');

const BASE = process.env.SOCKET_URL ?? 'http://127.0.0.1:8088';
const results = join(here, '..', 'results', process.env.RUN ?? 'n50');
const stopFile = join(results, 'latency.stop');
const dashboards = Number(process.argv[2] ?? 3);
const { admin } = JSON.parse(readFileSync(join(results, 'tokens.json'), 'utf8'));
rmSync(stopFile, { force: true });

const latencies = []; // hanya dari dashboard pertama, agar tiap titik dihitung sekali
const perDashboard = Array.from({ length: dashboards }, () => ({ location: 0, area: 0, status: 0 }));
let disconnects = 0;
let finishing = false;

const sockets = perDashboard.map((counts, d) => {
  const s = io(`${BASE}/live`, { auth: { token: admin }, transports: ['websocket'] });
  s.on('location:update', (e) => {
    counts.location++;
    if (d === 0) latencies.push(Date.now() - Date.parse(e.recordedAt));
  });
  s.on('courier:area', () => counts.area++);
  s.on('courier:status', () => counts.status++);
  s.on('disconnect', () => {
    if (!finishing) disconnects++;
  });
  s.on('connect_error', (err) => console.error(`dashboard ${d}: ${err.message}`));
  return s;
});

const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? null;

function finish() {
  finishing = true;
  for (const s of sockets) s.close();
  const sorted = [...latencies].sort((a, b) => a - b);
  const out = {
    dashboards,
    events: sorted.length,
    over5s: sorted.filter((v) => v > 5000).length,
    p50Ms: pct(sorted, 50),
    p95Ms: pct(sorted, 95),
    p99Ms: pct(sorted, 99),
    maxMs: sorted.at(-1) ?? null,
    disconnects,
    perDashboard,
  };
  writeFileSync(join(results, 'latency.json'), JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out));
  process.exit(0);
}

process.on('SIGINT', finish);
process.on('SIGTERM', finish);
setInterval(() => {
  if (existsSync(stopFile)) finish();
}, 1000);
