/**
 * Rute simulasi yang dipakai bersama oleh k6 (kirim lokasi) dan prepare.mjs (letak area).
 *
 * Posisi tiap HP adalah fungsi dari waktu, bukan dari langkah sebelumnya. Karena itu titik
 * dari skenario mana pun (lonjakan antrian maupun kirim rutin) selalu konsisten satu sama
 * lain dan lolos cek kecepatan wajar di server, berapa pun urutan skenarionya.
 */

/* global __ENV */
const env = typeof __ENV !== 'undefined' ? __ENV : typeof process !== 'undefined' ? process.env : {};
/** Jumlah HP, diatur lewat env DEVICES (default 50). */
export const DEVICE_COUNT = Number(env.DEVICES || 50);
/** 70% HP bergerak (kirim tiap 5 detik), sisanya diam (heartbeat tiap 60 detik). */
export const MOVING_COUNT = Math.round(DEVICE_COUNT * 0.7);
export const AREA_COUNT = 20;

const BASE_LAT = -6.25;
const BASE_LNG = 106.75;
const GRID_STEP_DEG = 0.02; // ±2,2 km antar pusat rute
const RADIUS_M = 800; // keliling ±5 km
const SPEED_MPS = 8; // ±29 km/jam, motor di kota
const M_PER_DEG_LAT = 111_320;

export function isMoving(i) {
  return i < MOVING_COUNT;
}

function center(i) {
  return { lat: BASE_LAT + Math.floor(i / 10) * GRID_STEP_DEG, lng: BASE_LNG + (i % 10) * GRID_STEP_DEG };
}

function offset(c, northM, eastM) {
  return {
    lat: c.lat + northM / M_PER_DEG_LAT,
    lng: c.lng + eastM / (M_PER_DEG_LAT * Math.cos((c.lat * Math.PI) / 180)),
  };
}

/** Angka semu-acak yang stabil untuk (HP, detik). */
function noise(i, sec) {
  const x = Math.sin(i * 12.9898 + sec * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** Titik lokasi HP ke-i pada waktu tMs, dalam format POST /locations/batch. */
export function pointAt(i, tMs) {
  const sec = Math.floor(tMs / 1000);
  const c = center(i);
  let pos;
  let speed;
  let heading;
  if (isMoving(i)) {
    // Berputar searah jarum jam mengelilingi pusat; fase awal berbeda per HP.
    const angle = (SPEED_MPS * (tMs / 1000)) / RADIUS_M + i * 0.7;
    pos = offset(c, RADIUS_M * Math.cos(angle), RADIUS_M * Math.sin(angle));
    speed = SPEED_MPS;
    heading = (((angle * 180) / Math.PI + 90) % 360 + 360) % 360;
  } else {
    // Diam di pusat dengan goyangan GPS beberapa meter.
    pos = offset(c, (noise(i, sec) - 0.5) * 6, (noise(i + 99, sec) - 0.5) * 6);
    speed = 0;
    heading = null;
  }
  return {
    lat: Number(pos.lat.toFixed(7)),
    lng: Number(pos.lng.toFixed(7)),
    accuracy: Number((5 + noise(i + 7, sec) * 15).toFixed(1)), // 5–20 m, seperti GPS di luar ruangan
    speed,
    heading: heading === null ? null : Number(heading.toFixed(1)),
    battery: 80,
    recordedAt: new Date(tMs).toISOString(),
  };
}

/**
 * 20 area poligon yang dilewati 20 HP bergerak pertama: tiap area memotong lingkaran rute,
 * sehingga HP itu masuk dan keluar area sekali per putaran (±10 menit).
 * Bentuknya segi-12 (±160 m) agar cek titik-dalam-poligon tidak terlalu ringan.
 */
export function areaPolygons() {
  const areas = [];
  for (let k = 0; k < AREA_COUNT; k++) {
    const c = center(k);
    const mid = offset(c, 0, RADIUS_M); // titik paling timur lingkaran rute
    const ring = [];
    for (let v = 0; v < 12; v++) {
      const a = (v / 12) * 2 * Math.PI;
      const p = offset(mid, 160 * Math.cos(a), 160 * Math.sin(a));
      ring.push([Number(p.lng.toFixed(7)), Number(p.lat.toFixed(7))]);
    }
    ring.push(ring[0]);
    areas.push({ name: `LT Area ${String(k + 1).padStart(2, '0')}`, area: { type: 'Polygon', coordinates: [ring] } });
  }
  return areas;
}
