import { Inject, Injectable } from '@nestjs/common';
import {
  type CourierStatusEvent,
  type LivePosition,
  type LocationUpdateEvent,
  OFFLINE_AFTER_MS,
  REDIS_KEYS,
} from '@gps/shared';
import type { Redis } from 'ioredis';
import { REDIS } from '../redis/redis.module';

/** Posisi terakhir yang tersimpan di Redis: payload event + timestamp numerik untuk perbandingan. */
export type StoredLastPosition = LocationUpdateEvent & { ts: number };

/**
 * Ganti posisi terakhir hanya bila titik baru lebih baru, lalu publish event-nya.
 * Atomik di Redis agar dua batch yang datang bersamaan tidak saling menimpa mundur.
 * KEYS[1] = courier:{id}:last, ARGV[1] = JSON, ARGV[2] = ts, ARGV[3] = channel, ARGV[4] = payload event.
 */
const SET_IF_NEWER = `
local cur = redis.call('GET', KEYS[1])
if cur then
  local ok, decoded = pcall(cjson.decode, cur)
  if ok and decoded.ts and tonumber(decoded.ts) >= tonumber(ARGV[2]) then
    return 0
  end
end
redis.call('SET', KEYS[1], ARGV[1])
redis.call('PUBLISH', ARGV[3], ARGV[4])
return 1
`;

/**
 * Catat waktu data terakhir (hanya maju) dan kembalikan nilai sebelumnya.
 * KEYS[1] = couriers:last_seen, ARGV[1] = epoch ms, ARGV[2] = courierId.
 */
const TOUCH_LAST_SEEN = `
local prev = redis.call('ZSCORE', KEYS[1], ARGV[2])
redis.call('ZADD', KEYS[1], 'GT', ARGV[1], ARGV[2])
return prev
`;

type RedisWithCommands = Redis & {
  setLastIfNewer(key: string, json: string, ts: string, channel: string, payload: string): Promise<number>;
  touchLastSeen(key: string, at: string, courierId: string): Promise<string | null>;
};

/** Posisi live kurir di Redis (B-03) dan penyebaran event ke gateway (B-02). */
@Injectable()
export class LiveStore {
  private readonly redis: RedisWithCommands;

  constructor(@Inject(REDIS) redis: Redis) {
    redis.defineCommand('setLastIfNewer', { numberOfKeys: 1, lua: SET_IF_NEWER });
    redis.defineCommand('touchLastSeen', { numberOfKeys: 1, lua: TOUCH_LAST_SEEN });
    this.redis = redis as RedisWithCommands;
  }

  async getLast(courierId: string): Promise<StoredLastPosition | null> {
    const raw = await this.redis.get(REDIS_KEYS.courierLast(courierId));
    return parseStored(raw);
  }

  /** Posisi terakhir dan waktu data terakhir untuk banyak kurir sekaligus (snapshot dashboard). */
  async getMany(courierIds: string[]): Promise<Map<string, { position: LivePosition | null; lastSeen: number | null }>> {
    const result = new Map<string, { position: LivePosition | null; lastSeen: number | null }>();
    if (courierIds.length === 0) return result;

    const [raws, scores] = await Promise.all([
      this.redis.mget(courierIds.map((id) => REDIS_KEYS.courierLast(id))),
      this.redis.zmscore(REDIS_KEYS.courierLastSeen, ...courierIds),
    ]);
    courierIds.forEach((id, i) => {
      const stored = parseStored(raws[i] ?? null);
      const score = scores[i];
      result.set(id, {
        position: stored ? toPosition(stored) : null,
        lastSeen: score === null || score === undefined ? null : Number(score),
      });
    });
    return result;
  }

  /** @returns true bila posisi diperbarui dan event dipublish. */
  async setLastIfNewer(event: LocationUpdateEvent): Promise<boolean> {
    const ts = Date.parse(event.recordedAt);
    const stored: StoredLastPosition = { ...event, ts };
    const updated = await this.redis.setLastIfNewer(
      REDIS_KEYS.courierLast(event.courierId),
      JSON.stringify(stored),
      String(ts),
      REDIS_KEYS.locationChannel,
      JSON.stringify(event),
    );
    return updated === 1;
  }

  /**
   * Catat kapan data terakhir diterima dari kurir; dasar status online/offline (B-04).
   * Bila kurir sebelumnya offline (atau belum pernah terlihat), event `online` dipublish.
   */
  async touchLastSeen(courierId: string, at: number): Promise<void> {
    const prev = await this.redis.touchLastSeen(REDIS_KEYS.courierLastSeen, String(at), courierId);
    const wasOffline = prev === null || at - Number(prev) > OFFLINE_AFTER_MS;
    if (wasOffline) {
      await this.publishStatus({ courierId, status: 'online', lastSeenAt: new Date(at).toISOString() });
    }
  }

  async publishStatus(event: CourierStatusEvent): Promise<void> {
    await this.redis.publish(REDIS_KEYS.statusChannel, JSON.stringify(event));
  }

  /** Hapus data live kurir, mis. saat akun dinonaktifkan. */
  async forget(courierId: string): Promise<void> {
    await this.redis.multi().del(REDIS_KEYS.courierLast(courierId)).zrem(REDIS_KEYS.courierLastSeen, courierId).exec();
  }

  /** true sekali per jendela waktu per kunci; dipakai untuk membatasi penulisan ke database. */
  async once(key: string, windowSeconds: number): Promise<boolean> {
    return (await this.redis.set(key, '1', 'EX', windowSeconds, 'NX')) === 'OK';
  }
}

function parseStored(raw: string | null): StoredLastPosition | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredLastPosition;
  } catch {
    return null;
  }
}

function toPosition(s: StoredLastPosition): LivePosition {
  return {
    lat: s.lat,
    lng: s.lng,
    accuracy: s.accuracy,
    speed: s.speed,
    heading: s.heading,
    battery: s.battery,
    recordedAt: s.recordedAt,
  };
}
