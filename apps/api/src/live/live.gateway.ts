import { Inject, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { type OnGatewayInit, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { REDIS_KEYS, SOCKET } from '@gps/shared';
import type { Redis } from 'ioredis';
import type { Namespace, Socket } from 'socket.io';
import type { AccessTokenPayload } from '../auth/auth.types';
import { REDIS } from '../redis/redis.module';

const CHANNEL_EVENTS: Record<string, string> = {
  [REDIS_KEYS.locationChannel]: SOCKET.events.locationUpdate,
  [REDIS_KEYS.statusChannel]: SOCKET.events.courierStatus,
  [REDIS_KEYS.areaChannel]: SOCKET.events.courierArea,
  [REDIS_KEYS.geofenceChannel]: SOCKET.events.geofenceChanged,
};

/**
 * Gateway realtime dashboard (B-02). Admin terhubung ke namespace /live dengan access token
 * di `auth.token`, lalu masuk room admins. Event datang dari Redis pub/sub, sehingga
 * setiap instance api meneruskan event dari instance mana pun.
 */
@WebSocketGateway({ namespace: SOCKET.namespace })
export class LiveGateway implements OnGatewayInit, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LiveGateway.name);
  private subscriber?: Redis;

  @WebSocketServer()
  private readonly server!: Namespace;

  constructor(
    private readonly jwt: JwtService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  afterInit(nsp: Namespace) {
    nsp.use((socket, next) => {
      this.authenticate(socket)
        .then(() => next())
        .catch((err: Error) => next(err));
    });
    nsp.on('connection', (socket) => void socket.join(SOCKET.rooms.admins));
  }

  async onModuleInit() {
    this.subscriber = this.redis.duplicate();
    this.subscriber.on('message', (channel: string, message: string) => {
      const event = CHANNEL_EVENTS[channel];
      if (!event) return;
      try {
        this.server.to(SOCKET.rooms.admins).emit(event, JSON.parse(message));
      } catch (err) {
        this.logger.warn(`Event ${channel} tidak valid: ${String(err)}`);
      }
    });
    await this.subscriber.subscribe(...Object.keys(CHANNEL_EVENTS));
  }

  async onModuleDestroy() {
    await this.subscriber?.quit();
  }

  /** Hanya admin. Socket diputus saat access token kedaluwarsa; klien menyambung ulang dengan token baru. */
  private async authenticate(socket: Socket): Promise<void> {
    const token: unknown = socket.handshake.auth?.token;
    if (typeof token !== 'string' || !token) throw new Error('unauthorized');

    let payload: AccessTokenPayload & { exp?: number };
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      throw new Error('unauthorized');
    }
    if (payload.role !== 'admin') throw new Error('forbidden');

    if (payload.exp) {
      const timer = setTimeout(() => socket.disconnect(true), Math.max(payload.exp * 1000 - Date.now(), 0));
      socket.once('disconnect', () => clearTimeout(timer));
    }
  }
}
