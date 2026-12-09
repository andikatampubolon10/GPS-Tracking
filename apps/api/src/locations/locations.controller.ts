import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { type LocationBatch, locationBatchSchema } from '@gps/shared';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { LocationsService } from './locations.service';

@Controller('locations')
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  /** Kirim 1–100 titik sekaligus dari HP kurir (M-06, B-01). */
  @Roles('courier')
  @Post('batch')
  @HttpCode(200)
  ingest(@CurrentUser() user: AuthUser, @Body({ schema: locationBatchSchema }) body: LocationBatch) {
    return this.locations.ingest(user, body);
  }
}
