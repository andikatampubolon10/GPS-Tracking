/**
 * Merangkum hasil run.sh ke results/summary.md: CPU/RAM per container, respons API (k6),
 * jeda realtime, dan ukuran database yang dikalikan ke per hari.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'results', process.env.RUN ?? 'n50');
const read = (f) => readFileSync(join(dir, f), 'utf8');
const json = (f) => (existsSync(join(dir, f)) ? JSON.parse(read(f)) : null);
const kv = (f) => Object.fromEntries(read(f).trim().split('\n').map((l) => l.split(',')).map(([k, v]) => [k, Number(v)]));

const CPUS = 2;
const N = Number(process.env.DEVICES ?? 50);
const MOVING = Math.round(N * 0.7);
const phases = kv('phases.csv');

const UNITS = { B: 1 / 2 ** 20, KiB: 1 / 1024, MiB: 1, GiB: 1024 };
function mib(s) {
  const m = /([\d.]+)\s*([KMG]?i?B)/.exec(s);
  return m ? Number(m[1]) * (UNITS[m[2]] ?? 1) : 0;
}

const samples = read('stats.csv')
  .trim()
  .split('\n')
  .map((l) => l.split(','))
  .map(([ts, name, cpu, mem]) => ({
    ts: Number(ts),
    name: name.replace(/^gps-loadtest-|-1$/g, ''),
    cpu: Number(cpu.replace('%', '')),
    mem: mib(mem.split('/')[0]),
  }));

function window(from, to) {
  const rows = samples.filter((s) => s.ts >= from && s.ts <= to);
  const byName = {};
  const byTs = {};
  for (const r of rows) {
    (byName[r.name] ??= []).push(r);
    const t = (byTs[r.ts] ??= { cpu: 0, mem: 0 });
    t.cpu += r.cpu;
    t.mem += r.mem;
  }
  const avg = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
  const max = (a) => a.reduce((x, y) => Math.max(x, y), 0);
  const containers = Object.entries(byName).map(([name, r]) => ({
    name,
    cpuAvg: avg(r.map((x) => x.cpu)),
    cpuMax: max(r.map((x) => x.cpu)),
    memAvg: avg(r.map((x) => x.mem)),
    memMax: max(r.map((x) => x.mem)),
  }));
  const totals = Object.values(byTs);
  return {
    containers,
    cpuAvgPct: avg(totals.map((t) => t.cpu)) / CPUS,
    cpuMaxPct: max(totals.map((t) => t.cpu)) / CPUS,
    memMaxMiB: max(totals.map((t) => t.mem)),
    samples: totals.length,
  };
}

const f1 = (n) => (n == null ? '—' : n.toFixed(1));
const f0 = (n) => (n == null ? '—' : Math.round(n).toLocaleString('id-ID'));
const mb = (bytes) => (bytes / 1e6).toFixed(1);

function k6Block(name, data) {
  if (!data) return `_k6 ${name} tidak menghasilkan ringkasan._\n`;
  const m = data.metrics;
  const d = m.http_req_duration.values;
  const reqs = m.http_reqs.values.count;
  const thresholds = Object.entries(m)
    .flatMap(([metric, v]) => Object.entries(v.thresholds ?? {}).map(([t, r]) => `${metric} ${t}: ${r.ok ? 'lulus' : 'GAGAL'}`))
    .join('; ');
  return [
    `| Metrik | Nilai |`,
    `|---|---|`,
    `| Durasi | ${f1(data.state.testRunDurationMs / 1000)} detik |`,
    `| Kiriman (request) | ${f0(reqs)} (${f1(m.http_reqs.values.rate)}/detik) |`,
    `| Titik terkirim / ditolak server | ${f0(m.points_sent?.values.count)} / ${f0(m.points_rejected?.values.count ?? 0)} |`,
    `| Respons API rata-rata / median / p95 / maks | ${f1(d.avg)} / ${f1(d.med)} / ${f1(d['p(95)'])} / ${f1(d.max)} ms |`,
    `| Error kiriman | ${(m.http_req_failed.values.rate * 100).toFixed(2)}% (batch tidak utuh: ${((1 - (m.batch_ok?.values.rate ?? 1)) * 100).toFixed(2)}%) |`,
    `| Byte naik / turun per kiriman (HTTP, tanpa TLS) | ${f0(m.data_sent.values.count / reqs)} / ${f0(m.data_received.values.count / reqs)} B |`,
    `| Threshold | ${thresholds} |`,
    '',
  ].join('\n');
}

function resourceBlock(w) {
  const lines = [
    `| Container | CPU rata-rata | CPU puncak | RAM rata-rata | RAM puncak |`,
    `|---|---|---|---|---|`,
    ...w.containers
      .sort((a, b) => b.memMax - a.memMax)
      .map((c) => `| ${c.name} | ${f1(c.cpuAvg)}% | ${f1(c.cpuMax)}% | ${f0(c.memAvg)} MiB | ${f0(c.memMax)} MiB |`),
    `| **Total (dari ${CPUS} vCPU)** | **${f1(w.cpuAvgPct)}%** | **${f1(w.cpuMaxPct)}%** | | **${f0(w.memMaxMiB)} MiB** |`,
    '',
    `_${w.samples} sampel docker stats. CPU per container dalam % dari 1 core; total dibagi ${CPUS} core._`,
    '',
  ];
  return lines.join('\n');
}

const steadyK6 = json('k6-steady.json');
const spikeK6 = json('k6-spike.json');
const latency = json('latency.json');
const db = kv('db.csv');
const steadySec = steadyK6 ? steadyK6.state.testRunDurationMs / 1000 : phases.steady_end - phases.steady_start;

const idle = window(phases.idle_end - 20, phases.idle_end);
const spike = window(phases.spike_start, phases.spike_end + 5);
const steady = window(phases.steady_start + 15, phases.steady_end);

const bytesPerRow = db.bytes_raw / db.rows_total;
const compressRatio = db.bytes_raw / db.bytes_compressed;
const rowsPerDayMix = (db.rows_steady / steadySec) * 86_400;
const rowsPerDayWorst = N * 17_280;

const out = `# Hasil uji beban ${N} HP

Dijalankan ${new Date(phases.steady_start * 1000).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB.
Server (postgres, redis, api, caddy) dipasang ke 2 CPU yang sama dengan batas memori seperti VPS produksi;
k6 berjalan di CPU lain.

## Ringkasan terhadap kriteria lulus PRD

| Metrik | Target | Hasil | Status |
|---|---|---|---|
| CPU rata-rata (rutin) | < 50% | ${f1(steady.cpuAvgPct)}% (puncak ${f1(steady.cpuMaxPct)}%) | ${steady.cpuAvgPct < 50 ? 'Lulus' : 'Gagal'} |
| RAM total container (puncak) | < 3,5 GB | ${f0(steady.memMaxMiB)} MiB | ${steady.memMaxMiB < 3584 ? 'Lulus' : 'Gagal'} |
| Respons API p95 (rutin) | < 200 ms | ${f1(steadyK6?.metrics.http_req_duration.values['p(95)'])} ms | ${(steadyK6?.metrics.http_req_duration.values['p(95)'] ?? 1e9) < 200 ? 'Lulus' : 'Gagal'} |
| Respons API p95 (lonjakan) | — | ${f1(spikeK6?.metrics.http_req_duration.values['p(95)'])} ms | |
| Titik tampil di web (p95) | < 5 detik | ${latency ? `${f0(latency.p95Ms)} ms (maks ${f0(latency.maxMs)} ms, ${latency.over5s} event > 5 dtk dari ${f0(latency.events)})` : '—'} | ${latency && latency.p95Ms < 5000 ? 'Lulus' : 'Gagal'} |
| Error kiriman | 0% | rutin ${((steadyK6?.metrics.http_req_failed.values.rate ?? 1) * 100).toFixed(2)}%, lonjakan ${((spikeK6?.metrics.http_req_failed.values.rate ?? 1) * 100).toFixed(2)}% | ${(steadyK6?.metrics.http_req_failed.values.rate ?? 1) === 0 && (spikeK6?.metrics.http_req_failed.values.rate ?? 1) === 0 ? 'Lulus' : 'Gagal'} |

## Skenario rutin: ${MOVING} HP bergerak (tiap 5 detik) + ${N - MOVING} HP diam (tiap 60 detik)

${k6Block('steady', steadyK6)}
${resourceBlock(steady)}
Dashboard admin terhubung: ${latency?.dashboards ?? '—'}, event location:update per dashboard: ${latency?.perDashboard.map((d) => d.location).join(' / ') ?? '—'}, event area: ${latency?.perDashboard[0]?.area ?? '—'}, socket terputus: ${latency?.disconnects ?? '—'}.

## Skenario lonjakan: ${N} HP online bersamaan, masing-masing 100 titik

${k6Block('spike', spikeK6)}
${resourceBlock(spike)}
## Saat menganggur (sebelum uji)

${resourceBlock(idle)}
## Disk

| Metrik | Nilai |
|---|---|
| Baris lokasi tersimpan (total / dari skenario rutin) | ${f0(db.rows_total)} / ${f0(db.rows_steady)} |
| Ukuran tabel lokasi mentah (data + index) | ${mb(db.bytes_raw)} MB, ±${f0(bytesPerRow)} B/baris |
| Setelah kompresi TimescaleDB | ${mb(db.bytes_compressed)} MB (${f1(compressRatio)}× lebih kecil) |
| Per hari dengan campuran uji ini (${f0(rowsPerDayMix)} baris) | ±${mb(rowsPerDayMix * bytesPerRow)} MB mentah, ±${mb((rowsPerDayMix * bytesPerRow) / compressRatio)} MB terkompresi |
| Per hari terburuk: ${N} HP bergerak 24 jam (${f0(rowsPerDayWorst)} baris) | ±${mb(rowsPerDayWorst * bytesPerRow)} MB mentah, ±${mb((rowsPerDayWorst * bytesPerRow) / compressRatio)} MB terkompresi |
| Event area tercatat | ${f0(db.geofence_events)} |

_Byte per baris dihitung dari tabel kecil, sehingga sudah termasuk overhead halaman/index yang relatif besar; angka per hari cenderung sedikit lebih tinggi dari kenyataan._
`;

writeFileSync(join(dir, 'summary.md'), out);
const v = (d, k) => d?.metrics.http_req_duration.values[k] ?? null;
writeFileSync(
  join(dir, 'metrics.json'),
  JSON.stringify(
    {
      devices: N,
      steady: {
        reqPerSec: steadyK6?.metrics.http_reqs.values.rate ?? null,
        p50: v(steadyK6, 'med'),
        p95: v(steadyK6, 'p(95)'),
        max: v(steadyK6, 'max'),
        errorRate: steadyK6?.metrics.http_req_failed.values.rate ?? null,
        batchOk: steadyK6?.metrics.batch_ok?.values.rate ?? null,
        rejected: steadyK6?.metrics.points_rejected?.values.count ?? 0,
        cpuAvgPct: steady.cpuAvgPct,
        cpuMaxPct: steady.cpuMaxPct,
        memMaxMiB: steady.memMaxMiB,
        containers: steady.containers,
      },
      spike: { p95: v(spikeK6, 'p(95)'), max: v(spikeK6, 'max'), errorRate: spikeK6?.metrics.http_req_failed.values.rate ?? null, batchOk: spikeK6?.metrics.batch_ok?.values.rate ?? null },
      latency,
      disk: { bytesPerRow, compressRatio, rowsPerDayMix, rawMBPerDayMix: (rowsPerDayMix * bytesPerRow) / 1e6, compressedMBPerDayMix: (rowsPerDayMix * bytesPerRow) / compressRatio / 1e6 },
    },
    null,
    2,
  ),
);
console.log(out);
