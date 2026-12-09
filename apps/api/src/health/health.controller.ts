import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import { Public } from '../auth/decorators';
import type { Database } from '../db/client';
import { DB } from '../db/db.module';
import { REDIS } from '../redis/redis.module';

/** Dipakai Docker healthcheck dan Uptime Kuma. */
@Controller('health')
export class HealthController {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  @Public()
  @Get()
  async check() {
    const [database, redis] = await Promise.all([
      this.db.execute(sql`select 1`).then(
        () => 'up' as const,
        () => 'down' as const,
      ),
      this.redis.ping().then(
        () => 'up' as const,
        () => 'down' as const,
      ),
    ]);
    const result = { status: database === 'up' && redis === 'up' ? 'ok' : 'error', database, redis };
    if (result.status !== 'ok') throw new ServiceUnavailableException(result);
    return result;
  }
}
