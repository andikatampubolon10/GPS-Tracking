import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import {
  type CreateGeofenceRequest,
  createGeofenceSchema,
  type GeofenceEventsQuery,
  geofenceEventsQuerySchema,
  type UpdateGeofenceRequest,
  updateGeofenceSchema,
} from '@gps/shared';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { GeofencesService } from './geofences.service';

const idParam = { schema: z.uuid() };

@Roles('admin')
@Controller()
export class GeofencesController {
  constructor(private readonly geofences: GeofencesService) {}

  @Get('geofences')
  list() {
    return this.geofences.list();
  }

  @Post('geofences')
  create(@CurrentUser() auth: AuthUser, @Body({ schema: createGeofenceSchema }) body: CreateGeofenceRequest) {
    return this.geofences.create(auth, body);
  }

  /** Edit bentuk, nama, warna, atau aktif/nonaktif. */
  @Patch('geofences/:id')
  update(@Param('id', idParam) id: string, @Body({ schema: updateGeofenceSchema }) body: UpdateGeofenceRequest) {
    return this.geofences.update(id, body);
  }

  @Delete('geofences/:id')
  @HttpCode(204)
  async remove(@Param('id', idParam) id: string) {
    await this.geofences.remove(id);
  }

  /** Riwayat masuk/keluar area: ?courierId=&geofenceId=&from=&to= (maks. 31 hari). */
  @Get('geofence-events')
  events(@Query({ schema: geofenceEventsQuerySchema }) query: GeofenceEventsQuery) {
    return this.geofences.events(query);
  }
}
