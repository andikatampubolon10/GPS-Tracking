import { Controller, Get, Param, Query } from '@nestjs/common';
import { type HistoryQuery, historyQuerySchema } from '@gps/shared';
import { z } from 'zod';
import { Roles } from '../auth/decorators';
import { CouriersService } from './couriers.service';

@Roles('admin')
@Controller('couriers')
export class CouriersController {
  constructor(private readonly couriers: CouriersService) {}

  /** Posisi terakhir semua kurir (snapshot awal dashboard). */
  @Get('live')
  live() {
    return this.couriers.snapshot();
  }

  /** Riwayat rute untuk playback: ?from=&to= (ISO 8601, maks. 31 hari). */
  @Get(':id/history')
  history(@Param('id', { schema: z.uuid() }) id: string, @Query({ schema: historyQuerySchema }) query: HistoryQuery) {
    return this.couriers.history(id, query);
  }
}
