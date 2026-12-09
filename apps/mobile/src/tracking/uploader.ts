import { LOCATION_RULES, type LocationBatchResponse, TRACKING } from '@gps/shared';
import { ApiError, authRequest } from '@/lib/api';
import * as queue from './queue';

export type UploadError = 'offline' | 'auth' | 'server';

export interface UploadResult {
  sent: number;
  error?: UploadError;
}

let running: Promise<UploadResult> | null = null;

/** Kirim isi antrian per batch (≤ 100 titik) sampai habis atau gagal. Tidak berjalan ganda. */
export function flushQueue(): Promise<UploadResult> {
  running ??= flush().finally(() => {
    running = null;
  });
  return running;
}

async function flush(): Promise<UploadResult> {
  await queue.pruneOlderThan(new Date(Date.now() - LOCATION_RULES.maxAgeMs).toISOString());

  let sent = 0;
  for (;;) {
    const items = await queue.peek(TRACKING.maxBatchSize);
    if (items.length === 0) break;

    try {
      await authRequest<LocationBatchResponse>('/locations/batch', {
        method: 'POST',
        body: { points: items.map((i) => i.point) },
      });
    } catch (err) {
      const error = classify(err);
      if (error === 'drop') {
        // Batch tidak valid menurut server; dibuang agar antrian tidak macet selamanya.
        await queue.remove(items.map((i) => i.id));
        continue;
      }
      await queue.setValues({ lastError: error, lastErrorAt: Date.now() });
      return { sent, error };
    }

    // Titik yang ditolak validasi server juga dihapus: mengirim ulang tidak akan mengubah hasil.
    await queue.remove(items.map((i) => i.id));
    sent += items.length;
    await queue.setValues({ lastSentAt: Date.now(), lastError: null });
  }
  return { sent };
}

function classify(err: unknown): UploadError | 'drop' {
  if (!(err instanceof ApiError)) return 'server';
  if (err.status === 0) return 'offline';
  if (err.status === 401 || err.status === 403) return 'auth';
  if (err.status === 400 || err.status === 413 || err.status === 422) return 'drop';
  return 'server';
}
