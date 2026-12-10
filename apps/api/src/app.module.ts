import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module';
import { ConfigModule } from './config/config.module';
import { CouriersModule } from './couriers/couriers.module';
import { DbModule } from './db/db.module';
import { GeofencesModule } from './geofences/geofences.module';
import { HealthController } from './health/health.controller';
import { LiveModule } from './live/live.module';
import { LocationsModule } from './locations/locations.module';
import { PlacesModule } from './places/places.module';
import { RedisModule } from './redis/redis.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule,
    DbModule,
    RedisModule,
    // Batas default; endpoint auth memakai @Throttle sendiri.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    AuthModule,
    LiveModule,
    GeofencesModule,
    LocationsModule,
    CouriersModule,
    UsersModule,
    PlacesModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
