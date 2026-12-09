import type { LocationPoint } from '@gps/shared';
import * as SQLite from 'expo-sqlite';

/**
 * Antrian titik offline (M-06) dan status tracking, di SQLite agar aman saat aplikasi
 * ditutup, HP restart, atau task berjalan di JS context headless tanpa UI.
 */
let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

function db(): Promise<SQLite.SQLiteDatabase> {
  dbPromise ??= (async () => {
    const conn = await SQLite.openDatabaseAsync('tracking.db');
    await conn.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS outbox (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        recorded_at TEXT NOT NULL UNIQUE,
        payload TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS kv (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );
    `);
    return conn;
  })().catch((err) => {
    dbPromise = null;
    throw err;
  });
  return dbPromise;
}

export interface QueuedPoint {
  id: number;
  point: LocationPoint;
}

export async function enqueue(points: LocationPoint[]): Promise<void> {
  if (points.length === 0) return;
  const conn = await db();
  await conn.withTransactionAsync(async () => {
    for (const p of points) {
      await conn.runAsync('INSERT OR IGNORE INTO outbox (recorded_at, payload) VALUES (?, ?)', p.recordedAt, JSON.stringify(p));
    }
  });
}

/** Titik tertua lebih dulu, agar riwayat di server terisi berurutan. */
export async function peek(limit: number): Promise<QueuedPoint[]> {
  const conn = await db();
  const rows = await conn.getAllAsync<{ id: number; payload: string }>(
    'SELECT id, payload FROM outbox ORDER BY recorded_at ASC LIMIT ?',
    limit,
  );
  return rows.map((r) => ({ id: r.id, point: JSON.parse(r.payload) as LocationPoint }));
}

export async function remove(ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  const conn = await db();
  await conn.runAsync(`DELETE FROM outbox WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids);
}

/** Buang titik yang sudah pasti ditolak server karena terlalu lama. */
export async function pruneOlderThan(isoTime: string): Promise<void> {
  const conn = await db();
  await conn.runAsync('DELETE FROM outbox WHERE recorded_at < ?', isoTime);
}

export async function count(): Promise<number> {
  const conn = await db();
  const row = await conn.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM outbox');
  return row?.n ?? 0;
}

export async function getValue<T>(key: string): Promise<T | null> {
  const conn = await db();
  const row = await conn.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', key);
  return row ? (JSON.parse(row.value) as T) : null;
}

export async function setValues(values: Record<string, unknown>): Promise<void> {
  const conn = await db();
  await conn.withTransactionAsync(async () => {
    for (const [key, value] of Object.entries(values)) {
      await conn.runAsync(
        'INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        key,
        JSON.stringify(value),
      );
    }
  });
}

/** Saat logout: hapus antrian dan status. */
export async function clearAll(): Promise<void> {
  const conn = await db();
  await conn.execAsync('DELETE FROM outbox; DELETE FROM kv;');
}
