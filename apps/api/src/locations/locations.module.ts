import { Module } from '@nestjs/common';
import { LiveStore } from '../live/live-store.service';
import { LocationsController } from './locations.controller';
import { LocationsService } from './locations.service';

@Module({
  controllers: [LocationsController],
  providers: [LocationsService, LiveStore],
})
export class LocationsModule {}
