import { Global, Module } from '@nestjs/common';
import { AreaTracker } from './area-tracker.service';
import { GeofenceCache } from './geofence-cache.service';
import { GeofencesController } from './geofences.controller';
import { GeofencesService } from './geofences.service';

/** Area poligon dan deteksi kedatangan kurir (Fase 2). */
@Global()
@Module({
  controllers: [GeofencesController],
  providers: [GeofenceCache, AreaTracker, GeofencesService],
  exports: [AreaTracker],
})
export class GeofencesModule {}
