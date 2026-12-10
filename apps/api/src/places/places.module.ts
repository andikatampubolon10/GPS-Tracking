import { Module } from '@nestjs/common';
import { PlacesController } from './places.controller';
import { PlacesService } from './places.service';

/** Pencarian lokasi untuk memindahkan peta (mis. sebelum menggambar area). */
@Module({
  controllers: [PlacesController],
  providers: [PlacesService],
})
export class PlacesModule {}
