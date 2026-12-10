/**
 * Uji beban kiriman lokasi (PRD Fase 3). Dua mode lewat env MODE:
 *
 *   steady : DEVICES HP (default 50) selama DURATION (default 30m). 70% bergerak kirim 1 titik tiap 5 detik,
 *            sisanya diam kirim heartbeat tiap 60 detik — sama dengan aplikasi Android sekarang.
 *   spike  : DEVICES HP online bersamaan, masing-masing mengirim antrian 100 titik sekaligus
 *            (misal setelah sinyal kembali).
 *
 * Token kurir dibuat oleh prepare.mjs ke /results/<RUN>/tokens.json.
 */
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Rate } from 'k6/metrics';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.1.0/index.js';
import { DEVICE_COUNT, isMoving, pointAt } from './route.mjs';

const MODE = __ENV.MODE || 'steady';
const BASE = __ENV.BASE_URL || 'http://caddy';
const DURATION = __ENV.DURATION || '30m';
const OUT = `/results/${__ENV.RUN || 'n50'}`;
const tokens = JSON.parse(open(`${OUT}/tokens.json`)).couriers;

const pointsSent = new Counter('points_sent');
const pointsRejected = new Counter('points_rejected');
const batchOk = new Rate('batch_ok');

const thresholds = {
  http_req_failed: ['rate==0'],
  batch_ok: ['rate==1'],
  http_req_duration: ['p(95)<200'],
};

export const options = {
  discardResponseBodies: false,
  thresholds,
  scenarios:
    MODE === 'spike'
      ? { spike: { executor: 'per-vu-iterations', vus: DEVICE_COUNT, iterations: 1, maxDuration: '5m' } }
      : { steady: { executor: 'constant-vus', vus: DEVICE_COUNT, duration: DURATION, gracefulStop: '10s' } },
};

function send(i, points) {
  const res = http.post(`${BASE}/locations/batch`, JSON.stringify({ points }), {
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens[i]}` },
    tags: { kind: isMoving(i) ? 'moving' : 'stationary' },
  });
  const body = res.status === 200 ? res.json() : null;
  const ok = check(res, {
    'status 200': (r) => r.status === 200,
    'semua titik diterima': () => body !== null && body.rejected.length === 0,
  });
  batchOk.add(ok);
  pointsSent.add(points.length);
  if (body) pointsRejected.add(body.rejected.length);
}

let started = false;

export default function () {
  const i = __VU - 1;

  if (MODE === 'spike') {
    // Antrian 100 titik terakhir (interval 5 detik), dikirim sekaligus.
    const now = Date.now();
    const points = [];
    for (let k = 99; k >= 0; k--) points.push(pointAt(i, now - k * 5000));
    send(i, points);
    return;
  }

  const interval = isMoving(i) ? 5 : 60;
  if (!started) {
    // HP tidak mengirim serempak: sebar waktu kirim pertama.
    started = true;
    sleep(Math.random() * interval);
  }
  const t0 = Date.now();
  send(i, [pointAt(i, t0)]);
  sleep(Math.max(0, interval - (Date.now() - t0) / 1000));
}

export function handleSummary(data) {
  return {
    [`${OUT}/k6-${MODE}.json`]: JSON.stringify(data, null, 2),
    stdout: textSummary(data, { indent: ' ', enableColors: false }),
  };
}
