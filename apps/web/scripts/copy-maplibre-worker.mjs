// Salin web worker MapLibre ke public/ agar bisa dimuat browser dari URL tetap.
// MapLibre mencari worker di sebelah file bundel-nya (import.meta.url); setelah dibundel
// Next lokasi itu tidak ada, jadi peta memanggil setWorkerUrl('/maplibre-gl-worker.mjs').
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const dist = path.dirname(require.resolve('maplibre-gl/package.json'));
const out = path.join(import.meta.dirname, '..', 'public');
mkdirSync(out, { recursive: true });
copyFileSync(path.join(dist, 'dist', 'maplibre-gl-worker.mjs'), path.join(out, 'maplibre-gl-worker.mjs'));
