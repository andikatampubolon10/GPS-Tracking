/**
 * Menyiapkan data uji: 50 akun kurir, login tiap HP, dan 20 area aktif.
 * Hasil token ditulis ke results/tokens.json untuk k6 dan latency.mjs.
 *
 * Login langsung ke api (port 3300), bukan lewat Caddy: login dibatasi 10/menit per IP,
 * sedangkan di lapangan tiap HP punya IP sendiri. Header X-Forwarded-For per HP meniru itu
 * (api memakai trust proxy 1).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { areaPolygons, DEVICE_COUNT } from '../k6/route.mjs';

const API = process.env.API_DIRECT ?? 'http://127.0.0.1:3300';
const ADMIN = { email: 'admin@loadtest.local', password: 'loadtest-admin' };
const COURIER_PASSWORD = 'loadtest-kurir';
const COLORS = ['#2563eb', '#16a34a', '#db2777', '#ea580c'];
const resultsDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'results', process.env.RUN ?? 'n50');

async function call(method, path, { token, body, ip } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(ip ? { 'X-Forwarded-For': ip } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

const pad = (n) => String(n).padStart(2, '0');

const admin = await call('POST', '/auth/login', { body: { ...ADMIN, client: 'web' }, ip: '10.200.0.1' });
if (admin.status !== 200) throw new Error(`Login admin gagal: ${admin.status}`);
const adminToken = admin.data.accessToken;

const couriers = [];
for (let i = 0; i < DEVICE_COUNT; i++) {
  const email = `lt-kurir-${pad(i + 1)}@loadtest.local`;
  const created = await call('POST', '/users', {
    token: adminToken,
    body: { name: `LT Kurir ${pad(i + 1)}`, email, password: COURIER_PASSWORD, role: 'courier' },
  });
  if (created.status !== 201 && created.status !== 409) throw new Error(`Buat ${email} gagal: ${created.status}`);

  const login = await call('POST', '/auth/login', {
    ip: `10.200.1.${i + 1}`,
    body: {
      email,
      password: COURIER_PASSWORD,
      client: 'mobile',
      device: { installationId: `loadtest-device-${pad(i + 1)}`, model: 'k6', androidVersion: '14', appVersion: 'loadtest' },
    },
  });
  if (login.status !== 200) throw new Error(`Login ${email} gagal: ${login.status}`);
  couriers.push(login.data.accessToken);
}

const existing = await call('GET', '/geofences', { token: adminToken });
const names = new Set((existing.data ?? []).map((g) => g.name));
let createdAreas = 0;
for (const [k, a] of areaPolygons().entries()) {
  if (names.has(a.name)) continue;
  const res = await call('POST', '/geofences', { token: adminToken, body: { ...a, color: COLORS[k % COLORS.length] } });
  if (res.status !== 201) throw new Error(`Buat ${a.name} gagal: ${res.status} ${JSON.stringify(res.data)}`);
  createdAreas++;
}

mkdirSync(resultsDir, { recursive: true });
writeFileSync(join(resultsDir, 'tokens.json'), JSON.stringify({ admin: adminToken, couriers }, null, 2));
console.log(`Siap: ${couriers.length} kurir login, ${createdAreas} area baru (${names.size} sudah ada).`);
