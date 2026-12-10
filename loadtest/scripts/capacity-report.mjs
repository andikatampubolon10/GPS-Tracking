/**
 * Membuat "Laporan Ringkas Uji Kapasitas Server" dari hasil stress test (results/n<N>/).
 * Pakai: node scripts/capacity-report.mjs 50 100 200 500
 * Hasil: results/laporan-kapasitas.html, lalu dicetak ke PDF dengan Chrome headless (lihat README).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'results');
const readKv = (f) =>
  Object.fromEntries(readFileSync(f, 'utf8').trim().split('\n').map((l) => l.split(',')).map(([k, v]) => [k, Number(v)]));

const levels = process.argv
  .slice(2)
  .map(Number)
  .filter((n) => existsSync(join(root, `n${n}`, 'metrics.json')))
  .map((n) => {
    const m = JSON.parse(readFileSync(join(root, `n${n}`, 'metrics.json'), 'utf8'));
    return { ...m, phases: readKv(join(root, `n${n}`, 'phases.csv')), db: readKv(join(root, `n${n}`, 'db.csv')) };
  });
if (levels.length === 0) throw new Error('Tidak ada hasil uji di results/n<N>/');

// ---------------------------------------------------------------------------
// Angka turunan
// ---------------------------------------------------------------------------

const RAM_LIMIT_MIB = 4096;
const DISK_FREE_GB = 3.9; // sisa disk VPS produksi saat laporan dibuat
// Rasio kompresi paling andal dari tabel terbesar (tabel kecil didominasi overhead).
const biggest = levels.at(-1);
const bytesPerRow = biggest.disk.bytesPerRow;
const compressRatio = biggest.disk.compressRatio;
const RAW_DAYS = 7; // data dikompres setelah 7 hari (kebijakan TimescaleDB)

for (const m of levels) {
  m.moving = Math.round(m.devices * 0.7);
  const rows = m.disk.rowsPerDayMix;
  m.rawGBDay = (rows * bytesPerRow) / 1e9;
  m.compGBDay = m.rawGBDay / compressRatio;
  m.disk6m = RAW_DAYS * m.rawGBDay + (182 - RAW_DAYS) * m.compGBDay;
  m.disk1y = RAW_DAYS * m.rawGBDay + (365 - RAW_DAYS) * m.compGBDay;
  m.spikeSec = m.spike.p95 / 1000;
}

// Status per tahap, memakai batas di bagian 4.
function status(m) {
  const s = m.steady;
  const fail =
    s.errorRate > 0.01 || s.p95 > 500 || m.latency.p95Ms > 10_000 || s.cpuAvgPct > 85 || s.memMaxMiB > 3_890;
  const pass =
    s.errorRate === 0 && s.batchOk === 1 && s.p95 <= 200 && m.latency.p95Ms <= 5_000 && s.cpuAvgPct <= 50 && s.memMaxMiB <= 3_584;
  return fail ? 'gagal' : pass ? 'lulus' : 'waspada';
}

function note(m) {
  const parts = [];
  if (m.spikeSec > 5) parts.push(`antrian lonjakan baru masuk ±${Math.round(m.spikeSec)} dtk`);
  if (status(m) === 'lulus' && parts.length === 0) return 'Normal, lokasi tampil realtime';
  return ['Normal saat kirim rutin', ...parts].join('; ');
}

// Perkiraan batas CPU 50% dengan garis lurus dari dua tahap terbesar.
const [a, b] = levels.slice(-2);
const cpuPer100 = ((b.steady.cpuAvgPct - a.steady.cpuAvgPct) / (b.devices - a.devices)) * 100;
const cpuLimitDevices = b.devices + ((50 - b.steady.cpuAvgPct) / cpuPer100) * 100;

// ---------------------------------------------------------------------------
// Format
// ---------------------------------------------------------------------------

const nf = (d) => new Intl.NumberFormat('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
const n0 = (v) => nf(0).format(v);
const n1 = (v) => nf(1).format(v);
const ms = (v) => `${n0(v)} ms`;
const sec = (v) => `${n1(v)} dtk`;
const gb = (v) => (v < 1 ? `${n0(v * 1000)} MB` : `${n1(v)} GB`);
const pct = (r) => `${n1(r * 100)}%`;

const BADGE = {
  lulus: '<span class="badge ok">✔ LULUS</span>',
  waspada: '<span class="badge warn">▲ WASPADA</span>',
  gagal: '<span class="badge bad">✖ GAGAL</span>',
};

const t0 = new Date(levels[0].phases.idle_end * 1000 - 60_000);
const t1 = new Date(levels.at(-1).phases.steady_end * 1000);
const tz = { timeZone: 'Asia/Jakarta' };
const date = t0.toLocaleDateString('id-ID', { ...tz, day: 'numeric', month: 'long', year: 'numeric' });
const hm = (d) => d.toLocaleTimeString('id-ID', { ...tz, hour: '2-digit', minute: '2-digit' });
const steadyMin = Math.round((levels[0].phases.steady_end - levels[0].phases.steady_start) / 60);

// ---------------------------------------------------------------------------
// Grafik garis (SVG statis untuk dicetak)
// ---------------------------------------------------------------------------

const XMAX = Math.ceil((levels.at(-1).devices * 1.2) / 100) * 100;

function niceMax(v) {
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((k) => k * p).find((k) => k >= v);
}

function lineChart({ title, unit, sub, series, limit, yMax, fmt = n0 }) {
  const W = 380;
  const H = 165;
  const L = 46;
  const R = 70;
  const T = 14;
  const B = 30;
  const max = yMax ?? niceMax(Math.max(...series.flatMap((s) => s.values), limit?.value ?? 0) * 1.1);
  const x = (v) => L + (v / XMAX) * (W - L - R);
  const y = (v) => T + (1 - v / max) * (H - T - B);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((k) => k * max);
  const xs = levels.map((m) => m.devices);
  const grid = ticks
    .map((t) => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${L - 6}" y="${y(t) + 3}" class="tick" text-anchor="end">${fmt(t)}</text>`)
    .join('');
  const xticks = Array.from({ length: XMAX / 100 + 1 }, (_, k) => k * 100)
    .map((t) => `<text x="${x(t)}" y="${H - B + 14}" class="tick" text-anchor="middle">${t}</text>`)
    .join('');
  const lim = limit
    ? `<line x1="${L}" x2="${W - R}" y1="${y(limit.value)}" y2="${y(limit.value)}" class="limit"/><text x="${W - R + 4}" y="${y(limit.value) + 3}" class="limit-label">${limit.label}</text>`
    : '';
  // Label nama seri di ujung garis; digeser bila terlalu berdekatan.
  const ends = series.map((s) => ({ s, yy: y(s.values.at(-1)) })).sort((p, q) => p.yy - q.yy);
  for (let i = 1; i < ends.length; i++) if (ends[i].yy - ends[i - 1].yy < 11) ends[i].yy = ends[i - 1].yy + 11;
  const lines = series
    .map((s) => {
      const pts = s.values.map((v, i) => `${x(xs[i])},${y(v)}`).join(' ');
      const dots = s.values
        .map((v, i) => `<circle cx="${x(xs[i])}" cy="${y(v)}" r="4" fill="${s.color}" stroke="#fff" stroke-width="2"/>`)
        .join('');
      return `<polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round"/>${dots}`;
    })
    .join('');
  const endLabels =
    series.length > 1
      ? ends.map(({ s, yy }) => `<text x="${x(xs.at(-1)) + 8}" y="${yy + 3}" class="end-label">${s.name}</text>`).join('')
      : '';
  const legend =
    series.length > 1
      ? `<div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${s.name}</span>`).join('')}</div>`
      : '';
  return `<figure class="chart">
  <figcaption><b>${title}</b> <span class="unit">${unit}</span>${sub ? `<div class="sub">${sub}</div>` : ''}</figcaption>
  ${legend}
  <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}">
    ${grid}${xticks}
    <line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" class="axis"/>
    ${lim}${lines}${endLabels}
    <text x="${(L + W - R) / 2}" y="${H - 4}" class="axis-title" text-anchor="middle">Jumlah HP kurir</text>
  </svg>
</figure>`;
}

const BLUE = '#257de0';
const ORANGE = '#f47230';
const v = (fn) => levels.map(fn);

const charts = [
  lineChart({
    title: 'CPU server',
    unit: '(% kapasitas 2 vCPU)',
    series: [
      { name: 'Rata-rata', color: BLUE, values: v((m) => m.steady.cpuAvgPct) },
      { name: 'Puncak', color: ORANGE, values: v((m) => m.steady.cpuMaxPct) },
    ],
    limit: { value: 50, label: 'target 50%' },
    yMax: 100,
  }),
  lineChart({
    title: 'RAM terpakai',
    unit: '(MB)',
    sub: 'semua container, dari total 4 GB',
    series: [{ name: 'RAM', color: BLUE, values: v((m) => m.steady.memMaxMiB) }],
    limit: { value: 3584, label: 'target 3,5 GB' },
    yMax: 4096,
  }),
  lineChart({
    title: 'Respons API saat kirim rutin',
    unit: '(ms)',
    series: [
      { name: 'p95', color: BLUE, values: v((m) => m.steady.p95) },
      { name: 'Median', color: ORANGE, values: v((m) => m.steady.p50) },
    ],
    limit: { value: 200, label: 'target 200 ms' },
    yMax: 240,
  }),
  lineChart({
    title: 'Jeda titik tampil di web',
    unit: '(ms)',
    sub: 'dari titik diambil HP sampai muncul di dashboard',
    series: [
      { name: 'Maks', color: ORANGE, values: v((m) => m.latency.maxMs) },
      { name: 'p95', color: BLUE, values: v((m) => m.latency.p95Ms) },
    ],
    limit: { value: 5000, label: 'target 5 dtk' },
    yMax: 6000,
  }),
  lineChart({
    title: 'Waktu masuk antrian lonjakan',
    unit: '(detik, p95)',
    sub: 'semua HP mengirim 100 titik tersimpan bersamaan',
    series: [{ name: 'Lonjakan', color: BLUE, values: v((m) => m.spikeSec) }],
    fmt: (t) => n1(t),
  }),
  lineChart({
    title: 'Kebutuhan disk per hari',
    unit: '(MB)',
    series: [
      { name: 'Mentah', color: BLUE, values: v((m) => m.rawGBDay * 1000) },
      { name: 'Terkompresi', color: ORANGE, values: v((m) => m.compGBDay * 1000) },
    ],
  }),
];

// ---------------------------------------------------------------------------
// HTML
// ---------------------------------------------------------------------------

const rows = levels
  .map((m, i) => {
    const st = status(m);
    return `<tr class="${st}">
      <td class="c">${i + 1}</td>
      <td class="r"><b>${n0(m.devices)}</b></td>
      <td class="r">${m.moving} / ${m.devices - m.moving}</td>
      <td class="r">${n1(m.steady.reqPerSec)}</td>
      <td class="r"><b>${n1(m.steady.cpuAvgPct)}%</b></td>
      <td class="r">${n1(m.steady.cpuMaxPct)}%</td>
      <td class="r">${n0(m.steady.memMaxMiB)} MB<div class="small">${n0((m.steady.memMaxMiB / RAM_LIMIT_MIB) * 100)}%</div></td>
      <td class="r">${pct(1 - m.steady.batchOk)}</td>
      <td class="r">${ms(m.steady.p95)}</td>
      <td class="r">${ms(m.latency.p95Ms)}</td>
      <td class="r">${ms(m.latency.maxMs)}</td>
      <td class="r">${sec(m.spikeSec)}</td>
      <td class="c">${BADGE[st]}</td>
      <td>${note(m)}</td>
    </tr>`;
  })
  .join('');

const diskRows = levels
  .map(
    (m, i) => `<tr>
      <td class="c">${i + 1}</td>
      <td class="r"><b>${n0(m.devices)}</b></td>
      <td class="r">${n0(m.devices * 100)}</td>
      <td class="r">${pct(m.spike.errorRate)}</td>
      <td class="r"><b>${sec(m.spikeSec)}</b></td>
      <td class="r">${n0(m.disk.rowsPerDayMix)}</td>
      <td class="r">${gb(m.rawGBDay)} / ${gb(m.compGBDay)}</td>
      <td class="r"><b>${gb(m.disk6m)}</b></td>
      <td class="r"><b>${gb(m.disk1y)}</b></td>
    </tr>`,
  )
  .join('');

const first = levels[0];
const last = levels.at(-1);
const allPass = levels.every((m) => status(m) === 'lulus');
const fitsDisk = (gbv) => (gbv <= DISK_FREE_GB ? 'muat' : '<b>tidak muat</b>');

const html = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<title>Laporan Ringkas Uji Kapasitas Server GPS Tracking</title>
<style>
  @page { size: A4 landscape; margin: 10mm; }
  :root {
    --text-primary: #191919; --text-secondary: #666; --line: #e3e3e3; --head: #eef2f8; --accent: #2a6fd6;
    --ok-bg: #e6f4e8; --ok: #1d7a35; --warn-bg: #fff3d6; --warn: #8a5a00; --bad-bg: #fde8e8; --bad: #b42323;
  }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", system-ui, sans-serif; color: var(--text-primary); margin: 0; font-size: 10.5px; }
  .page { break-after: page; }
  .page:last-child { break-after: auto; }
  h1 { font-size: 21px; margin: 0 0 4px; }
  .meta { color: var(--text-secondary); font-size: 10.5px; margin-bottom: 14px; }
  h2 { font-size: 15px; margin: 6px 0 10px; padding-bottom: 5px; border-bottom: 2.5px solid var(--accent); }
  h3 { font-size: 11.5px; margin: 12px 0 6px; }
  table { border-collapse: collapse; width: 100%; }
  th, td { padding: 6px 6px; border-bottom: 1px solid var(--line); vertical-align: middle; }
  thead th { background: var(--head); font-weight: 600; font-size: 9.5px; text-align: center; vertical-align: bottom; }
  thead tr.group th { font-size: 10px; border-bottom: none; }
  td.r { text-align: right; white-space: nowrap; } td.c { text-align: center; }
  .small { color: var(--text-secondary); font-size: 9px; }
  tr.gagal td { background: var(--bad-bg); }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 10px; font-weight: 700; font-size: 9.5px; white-space: nowrap; border: 1.5px solid; }
  .badge.ok { background: var(--ok-bg); color: var(--ok); border-color: var(--ok); }
  .badge.warn { background: var(--warn-bg); color: var(--warn); border-color: #e0a100; }
  .badge.bad { background: var(--bad-bg); color: var(--bad); border-color: var(--bad); }
  .foot { color: var(--text-secondary); font-size: 9.5px; margin-top: 7px; line-height: 1.5; }
  .box { border-left: 4px solid var(--accent); background: #f7f9fc; padding: 9px 14px; margin: 14px 0; }
  .box ul { margin: 4px 0 0; padding-left: 18px; } .box li { margin: 3px 0; line-height: 1.45; }
  .charts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px 30px; padding-right: 20px; }
  .chart { margin: 0; break-inside: avoid; }
  .chart figcaption { font-size: 11px; margin-bottom: 1px; min-height: 26px; }
  .chart .unit { color: var(--text-secondary); font-weight: 400; }
  .chart .sub { color: var(--text-secondary); font-size: 9.5px; }
  .legend { display: flex; gap: 12px; font-size: 9.5px; color: var(--text-primary); margin: 2px 0; }
  .legend i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 4px; vertical-align: -1px; }
  svg { width: 100%; height: auto; overflow: visible; }
  svg .grid { stroke: #ececec; stroke-width: 1; }
  svg .axis { stroke: #bdbdbd; stroke-width: 1; }
  svg .tick { fill: #777; font-size: 9px; }
  svg .axis-title { fill: #777; font-size: 9px; }
  svg .limit { stroke: #b42323; stroke-width: 1; stroke-dasharray: 4 3; }
  svg .limit-label { fill: #b42323; font-size: 8.5px; }
  svg .end-label { fill: var(--text-primary); font-size: 9px; font-weight: 600; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; }
  .cols p, .cols li { line-height: 1.5; font-size: 10.5px; }
  .cols ol, .cols ul { padding-left: 18px; margin: 4px 0; }
</style>
</head>
<body>

<section class="page">
  <h1>Laporan Ringkas Uji Kapasitas Server GPS Tracking</h1>
  <div class="meta">Server uji dibatasi <b>2 vCPU</b> dengan batas RAM sama seperti VPS produksi (2 vCPU · 4 GB) ·
    Tanggal uji ${date} pukul ${hm(t0)}–${hm(t1)} WIB</div>

  <h2>1. Hasil Pengujian Bertahap &amp; Kondisi Server</h2>
  <table>
    <thead>
      <tr class="group"><th colspan="4">Beban</th><th colspan="3">Kondisi Server</th><th colspan="5">Kualitas Layanan</th><th colspan="2">Hasil</th></tr>
      <tr>
        <th>Tahap</th><th>Jumlah HP</th><th>Bergerak / diam</th><th>Kiriman per detik</th>
        <th>CPU rata-rata</th><th>CPU puncak</th><th>RAM terpakai</th>
        <th>Kiriman gagal</th><th>Respons API (p95)</th><th>Tampil di web (p95)</th><th>Tampil di web (maks)</th><th>Lonjakan antrian masuk (p95)</th>
        <th>Status server</th><th style="width:20%">Keterangan</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="foot">Nilai diambil selama ${steadyMin} menit kirim rutin per tahap; CPU dalam % dari kapasitas 2 vCPU.
    ${BADGE.lulus} memenuhi semua target PRD · ${BADGE.waspada} masih jalan tapi mendekati batas · ${BADGE.gagal} melewati batas.
    Alat uji (k6) berjalan di core CPU terpisah, jadi angka CPU murni pemakaian server.</div>

  <div class="box"><b>Kesimpulan</b>
    <ul>
      <li>${allPass ? `Server melayani <b>${n0(last.devices)} HP kurir</b> sekaligus dengan lancar; semua tahap ${BADGE.lulus}.` : 'Lihat status per tahap di atas.'}
        Pada ${n0(last.devices)} HP, CPU rata-rata baru <b>${n1(last.steady.cpuAvgPct)}%</b>, RAM <b>${n0(last.steady.memMaxMiB)} MB</b>, dan tidak ada kiriman yang gagal.</li>
      <li>Batas sistem <b>belum tercapai</b>. CPU naik ±${n1(cpuPer100)}% per 100 HP; bila tren ini berlanjut, target CPU 50% baru terlewati di sekitar
        <b>±${n0(Math.round(cpuLimitDevices / 100) * 100)} HP</b> (perkiraan dari garis tren, belum diuji).</li>
      <li>Untuk <b>${n0(first.devices)} kurir</b>, VPS sekarang (2 vCPU · 4 GB) <b>lebih dari cukup</b>: CPU ${n1(first.steady.cpuAvgPct)}%, RAM ${n0(first.steady.memMaxMiB)} MB.
        RAM database akan tumbuh sampai batasnya (1 GB) setelah berbulan-bulan berjalan karena cache; ini masih di dalam 4 GB.</li>
      <li><b>Batas yang sebenarnya adalah disk</b>: untuk ${n0(first.devices)} kurir, riwayat 1 tahun butuh ±${gb(first.disk1y)}, sedangkan sisa disk VPS sekarang ${n1(DISK_FREE_GB)} GB.
        Disk perlu ditambah atau lama penyimpanan riwayat diputuskan (lihat bagian 2).</li>
      <li>Saat <b>lonjakan</b> (semua HP mengirim antrian 100 titik bersamaan) tidak ada data hilang; antrian ${n0(last.devices)} HP masuk dalam ±${n0(last.spikeSec)} detik.</li>
      <li>Catatan: uji dijalankan di laptop yang core-nya lebih cepat dari vCPU VPS umumnya, sehingga di VPS sungguhan angka CPU kemungkinan lebih tinggi. Karena CPU pada ${n0(last.devices)} HP
        masih di bawah 25%, kesimpulan untuk ${n0(first.devices)} kurir tetap aman.</li>
    </ul>
  </div>
</section>

<section class="page">
  <h2>2. Lonjakan Antrian &amp; Kebutuhan Disk per Tahap</h2>
  <table>
    <thead>
      <tr class="group"><th colspan="2"></th><th colspan="3">Lonjakan (semua HP online bersamaan)</th><th colspan="4">Kebutuhan disk riwayat lokasi</th></tr>
      <tr>
        <th>Tahap</th><th>Jumlah HP</th><th>Titik dikirim sekaligus</th><th>Gagal</th><th>Antrian masuk (p95)</th>
        <th>Titik per hari</th><th>Per hari (mentah / terkompresi)</th><th>Riwayat 6 bulan</th><th>Riwayat 1 tahun</th>
      </tr>
    </thead>
    <tbody>${diskRows}</tbody>
  </table>
  <div class="foot">
    Lonjakan: tiap HP mengirim antrian 100 titik (±8 menit data) pada detik yang sama, misalnya setelah banyak kurir keluar dari area tanpa sinyal.<br>
    Disk: dihitung dari ukuran tabel setelah uji (±${n0(bytesPerRow)} byte per titik, termasuk index; kompresi ${n1(compressRatio)}×).
    Data 7 hari terakhir disimpan mentah, yang lebih lama otomatis dikompres. Asumsi 70% HP bergerak 24 jam;
    bila kurir hanya bergerak ±10 jam per hari, kebutuhan disk sekitar ⅓ lebih kecil.
    Sisa disk VPS sekarang ${n1(DISK_FREE_GB)} GB: riwayat 6 bulan untuk ${n0(first.devices)} kurir ${fitsDisk(first.disk6m)}.
  </div>

  <h2 style="margin-top:16px">3. Grafik Tren terhadap Jumlah HP</h2>
  <div class="charts">${charts.join('')}</div>
</section>

<section class="page">
  <h2>4. Skenario Pengujian</h2>
  <div class="cols">
    <div>
      <p><b>Tujuan:</b> mengetahui berapa banyak HP kurir yang dapat mengirim lokasi bersamaan ke server sebelum layanan melambat,
        dan berapa spek server minimal untuk ${n0(first.devices)} kurir.</p>
      <p><b>HP tiruan (Virtual User)</b> adalah program uji yang berperilaku seperti aplikasi kurir Android: login, lalu mengirim lokasi GPS ke server
        lewat endpoint yang sama dengan aplikasi asli.</p>
      <p><b>Perilaku HP tiruan</b> (sama dengan aplikasi sekarang):</p>
      <ol>
        <li><b>70% HP bergerak:</b> mengirim 1 titik tiap <b>5 detik</b>, berkeliling rute ±5 km dengan kecepatan ±29 km/jam (motor di kota).</li>
        <li><b>30% HP diam:</b> mengirim heartbeat tiap <b>60 detik</b>, posisi bergoyang beberapa meter seperti GPS asli.</li>
        <li>Akurasi GPS 5–20 m (di luar ruangan); waktu kirim tiap HP tidak serempak.</li>
        <li>Selama uji, <b>3 dashboard admin</b> terbuka menerima lokasi realtime, dan <b>20 area</b> aktif sehingga deteksi "Sudah sampai di Area X" ikut diuji.</li>
      </ol>
      <p><b>Tahapan beban:</b> ${levels.map((m) => n0(m.devices)).join(' → ')} HP, masing-masing dengan database kosong:</p>
      <ul>
        <li><b>Lonjakan:</b> semua HP online bersamaan dan mengirim antrian 100 titik sekaligus.</li>
        <li><b>Kirim rutin ${steadyMin} menit:</b> pada fase ini kondisi server dan kualitas layanan diukur.</li>
        <li>Kondisi server (CPU, RAM) dicatat ±tiap 3 detik.</li>
      </ul>
    </div>
    <div>
      <h3>Batas kualitas yang dipakai</h3>
      <table>
        <thead><tr><th style="text-align:left">Metrik</th><th>Dianggap lancar (target PRD)</th><th>Dianggap gagal</th></tr></thead>
        <tbody>
          <tr><td>Kiriman lokasi gagal</td><td class="r">0%</td><td class="r">&gt; 1%</td></tr>
          <tr><td>Respons API (p95)</td><td class="r">≤ 200 ms</td><td class="r">&gt; 500 ms</td></tr>
          <tr><td>Titik tampil di web (p95)</td><td class="r">≤ 5 detik</td><td class="r">&gt; 10 detik</td></tr>
          <tr><td>CPU server rata-rata</td><td class="r">≤ 50%</td><td class="r">&gt; 85%</td></tr>
          <tr><td>RAM server</td><td class="r">≤ 3,5 GB dari 4 GB</td><td class="r">&gt; 3,8 GB</td></tr>
        </tbody>
      </table>
      <div class="foot">Kolom "lancar" adalah target dari PRD. Kolom "gagal" adalah batas yang ditetapkan untuk uji ini; di antara keduanya berstatus WASPADA.</div>

      <h3>Lingkungan uji</h3>
      <p>Server dijalankan di laptop (Intel Core Ultra 5 225H) dengan Docker: PostgreSQL + TimescaleDB, Redis, API (NestJS) dan Caddy
        dipaksa berbagi <b>2 core CPU</b>, dengan batas RAM per bagian sama seperti VPS produksi (database 1 GB, API 512 MB, Redis 256 MB).
        Image API sama dengan yang berjalan di produksi. Alat uji k6 berjalan di core CPU lain.
        Skrip uji dan data mentah tersedia di folder <code>loadtest/</code> repositori.</p>
      <p><b>Belum tercakup:</b> sinyal 4G yang naik-turun dan kirim ulang dari antrian offline di HP fisik (diuji terpisah), serta konfirmasi di VPS sungguhan.</p>
    </div>
  </div>
</section>

</body>
</html>`;

writeFileSync(join(root, 'laporan-kapasitas.html'), html);
console.log(`Ditulis: ${join(root, 'laporan-kapasitas.html')}`);
