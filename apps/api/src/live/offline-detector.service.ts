import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { OFFLINE_AFTER_MS, REDIS_KEYS } from '@gps/shared';
import type { Redis } from 'ioredis';
import { REDIS } from '../redis/redis.module';
import { LiveStore } from './live-store.service';

const CHECK_INTERVAL_MS = 15_000;

/**
 * Tandai kurir offline bila tidak ada data > 2 menit (B-04).
 *
 * Tiap putaran memeriksa kurir yang waktu data terakhirnya baru saja melewati batas,
 * yaitu di antara batas putaran sebelumnya (disimpan di Redis) dan batas sekarang,
 * sehingga tiap kurir hanya diumumkan offline sekali. Kunci Redis memastikan hanya
 * satu instance api yang memeriksa per putaran.
 *
 * Push FCM untuk membangunkan aplikasi kurir belum dikirim: butuh project Firebase.
 */
@Injectable()
export class OfflineDetector implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(OfflineDetector.name);
  private timer?: ReturnType<typeof setInterval>;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly live: LiveStore,
  ) {}

  onApplicationBootstrap() {
    this.timer = setInterval(() => {
      this.check().catch((err) => this.logger.warn(`Gagal memeriksa kurir offline: ${String(err)}`));
    }, CHECK_INTERVAL_MS);
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
  }

  async check(now = Date.now()): Promise<number> {
    const locked = await this.redis.set(REDIS_KEYS.offlineLock, '1', 'PX', CHECK_INTERVAL_MS - 1_000, 'NX');
    if (locked !== 'OK') return 0;

    const cutoff = now - OFFLINE_AFTER_MS;
    const prevRaw = await this.redis.get(REDIS_KEYS.offlineCursor);
    // Putaran pertama: jangan umumkan ulang kurir yang sudah lama offline.
    const prev = prevRaw === null ? cutoff : Math.min(Number(prevRaw), cutoff);

    const members = await this.redis.zrangebyscore(REDIS_KEYS.courierLastSeen, `(${prev}`, cutoff, 'WITHSCORES');
    await this.redis.set(REDIS_KEYS.offlineCursor, String(cutoff));

    for (let i = 0; i < members.length; i += 2) {
      await this.live.publishStatus({
        courierId: members[i]!,
        status: 'offline',
        lastSeenAt: new Date(Number(members[i + 1])).toISOString(),
      });
    }
    return members.length / 2;
  }
}
