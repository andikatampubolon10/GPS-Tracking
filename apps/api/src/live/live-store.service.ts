import { Inject, Injectable } from '@nestjs/common';
import { type LocationUpdateEvent, REDIS_KEYS } from '@gps/shared';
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

type RedisWithCommands = Redis & {
  setLastIfNewer(key: string, json: string, ts: string, channel: string, payload: string): Promise<number>;
};

/** Posisi live kurir di Redis (B-03) dan penyebaran event ke gateway (B-02). */
@Injectable()
export class LiveStore {
  private readonly redis: RedisWithCommands;

  constructor(@Inject(REDIS) redis: Redis) {
    redis.defineCommand('setLastIfNewer', { numberOfKeys: 1, lua: SET_IF_NEWER });
    this.redis = redis as RedisWithCommands;
  }

  async getLast(courierId: string): Promise<StoredLastPosition | null> {
    const raw = await this.redis.get(REDIS_KEYS.courierLast(courierId));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as StoredLastPosition;
    } catch {
      return null;
    }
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

  /** Catat kapan data terakhir diterima dari kurir; dasar status online/offline (B-04). */
  async touchLastSeen(courierId: string, at: number): Promise<void> {
    await this.redis.zadd(REDIS_KEYS.courierLastSeen, 'GT', at, courierId);
  }

  /** true sekali per jendela waktu per kunci; dipakai untuk membatasi penulisan ke database. */
  async once(key: string, windowSeconds: number): Promise<boolean> {
    return (await this.redis.set(key, '1', 'EX', windowSeconds, 'NX')) === 'OK';
  }
}
