/**
 * Membandingkan beberapa level uji (results/n50, n100, ...) ke results/stress.md.
 * Pakai: node scripts/compare.mjs 50 100 200 500
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'results');
const levels = process.argv
  .slice(2)
  .map(Number)
  .filter((n) => existsSync(join(root, `n${n}`, 'metrics.json')))
  .map((n) => JSON.parse(readFileSync(join(root, `n${n}`, 'metrics.json'), 'utf8')));

const f1 = (n) => (n == null ? '—' : n.toFixed(1));
const f0 = (n) => (n == null ? '—' : Math.round(n).toLocaleString('id-ID'));
const pct = (r) => (r == null ? '—' : `${(r * 100).toFixed(2)}%`);
const ok = (b) => (b ? 'ya' : '**tidak**');
const cont = (m, name) => m.steady.containers.find((c) => c.name === name) ?? {};

const pass = (m) =>
  m.steady.cpuAvgPct < 50 &&
  m.steady.memMaxMiB < 3584 &&
  (m.steady.p95 ?? 1e9) < 200 &&
  (m.latency?.p95Ms ?? 1e9) < 5000 &&
  m.steady.errorRate === 0 &&
  m.steady.batchOk === 1;

const head = `| Metrik | ${levels.map((m) => `${m.devices} HP`).join(' | ')} |\n|---|${levels.map(() => '---').join('|')}|`;
const row = (label, fn) => `| ${label} | ${levels.map(fn).join(' | ')} |`;

const out = `# Stress test: perbandingan jumlah HP

Server dibatasi 2 vCPU dengan batas memori seperti VPS produksi. Tiap level dijalankan dengan database baru:
lonjakan (semua HP kirim antrian 100 titik sekaligus) lalu kirim rutin (70% bergerak tiap 5 detik, 30% diam tiap 60 detik)
dengan 3 dashboard admin dan 20 area aktif.

## Kirim rutin

${head}
${row('Kiriman per detik', (m) => f1(m.steady.reqPerSec))}
${row('CPU rata-rata / puncak (dari 2 vCPU)', (m) => `${f1(m.steady.cpuAvgPct)}% / ${f1(m.steady.cpuMaxPct)}%`)}
${row('CPU api / postgres / caddy rata-rata (% 1 core)', (m) => `${f1(cont(m, 'api').cpuAvg)} / ${f1(cont(m, 'postgres').cpuAvg)} / ${f1(cont(m, 'caddy').cpuAvg)}`)}
${row('RAM total puncak', (m) => `${f0(m.steady.memMaxMiB)} MiB`)}
${row('RAM api / postgres puncak', (m) => `${f0(cont(m, 'api').memMax)} / ${f0(cont(m, 'postgres').memMax)} MiB`)}
${row('Respons API median / p95', (m) => `${f1(m.steady.p50)} / ${f1(m.steady.p95)} ms`)}
${row('Respons API maks', (m) => `${f0(m.steady.max)} ms`)}
${row('Error kiriman', (m) => pct(m.steady.errorRate))}
${row('Titik ditolak server', (m) => f0(m.steady.rejected))}
${row('Titik tampil di web p95 / maks', (m) => (m.latency ? `${f0(m.latency.p95Ms)} / ${f0(m.latency.maxMs)} ms` : '—'))}
${row('Event realtime > 5 detik', (m) => (m.latency ? `${f0(m.latency.over5s)} dari ${f0(m.latency.events)}` : '—'))}
${row('**Lulus semua kriteria PRD**', (m) => ok(pass(m)))}

## Lonjakan (semua HP kirim 100 titik bersamaan)

${head}
${row('Titik sekaligus', (m) => f0(m.devices * 100))}
${row('Respons p95 / maks', (m) => `${f0(m.spike.p95)} / ${f0(m.spike.max)} ms`)}
${row('Error', (m) => pct(m.spike.errorRate))}
${row('Batch tidak utuh', (m) => pct(m.spike.batchOk == null ? null : 1 - m.spike.batchOk))}

## Disk per hari (campuran uji, 70% HP bergerak 24 jam)

${head}
${row('Baris per hari', (m) => f0(m.disk.rowsPerDayMix))}
${row('Mentah / terkompresi', (m) => `${f0(m.disk.rawMBPerDayMix)} / ${f0(m.disk.compressedMBPerDayMix)} MB`)}

Kriteria lulus PRD: CPU rata-rata < 50%, RAM < 3,5 GB, respons p95 < 200 ms, titik tampil < 5 detik, error 0%.
`;

writeFileSync(join(root, 'stress.md'), out);
console.log(out);
