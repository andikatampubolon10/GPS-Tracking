import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { type PlaceSearchQuery, placeSearchQuerySchema } from '@gps/shared';
import { Roles } from '../auth/decorators';
import { PlacesService } from './places.service';

@Roles('admin')
@UseGuards(ThrottlerGuard)
@Controller('places')
export class PlacesController {
  constructor(private readonly places: PlacesService) {}

  /** Cari tempat untuk kotak cari di peta: ?q=&lat=&lng= */
  @Get('search')
  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  search(@Query({ schema: placeSearchQuerySchema }) query: PlaceSearchQuery) {
    return this.places.search(query);
  }
}
