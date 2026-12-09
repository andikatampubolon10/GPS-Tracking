import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import type { Pool } from 'pg';
import { ENV, type Env } from '../config/env';
import { createDatabase, type Database } from './client';

export const DB = Symbol('DB');
export const PG_POOL = Symbol('PG_POOL');

@Injectable()
class PoolCloser implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async onApplicationShutdown() {
    await this.pool.end();
  }
}

@Global()
@Module({
  providers: [
    {
      provide: 'DB_HANDLES',
      inject: [ENV],
      useFactory: (env: Env) => createDatabase(env.DATABASE_URL),
    },
    { provide: DB, inject: ['DB_HANDLES'], useFactory: (h: { db: Database }) => h.db },
    { provide: PG_POOL, inject: ['DB_HANDLES'], useFactory: (h: { pool: Pool }) => h.pool },
    PoolCloser,
  ],
  exports: [DB, PG_POOL],
})
export class DbModule {}
