import { Global, Module } from '@nestjs/common';
import { LiveGateway } from './live.gateway';
import { LiveStore } from './live-store.service';
import { OfflineDetector } from './offline-detector.service';

/** Posisi live di Redis, gateway Socket.IO, dan detektor offline. */
@Global()
@Module({
  providers: [LiveStore, LiveGateway, OfflineDetector],
  exports: [LiveStore],
})
export class LiveModule {}
