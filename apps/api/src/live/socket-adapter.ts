import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { ServerOptions } from 'socket.io';

/** Socket.IO dengan CORS yang sama seperti REST (origin dashboard dari env). */
export class SocketAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly origins: string[],
  ) {
    super(app);
  }

  override createIOServer(port: number, options?: ServerOptions) {
    return super.createIOServer(port, {
      ...options,
      cors: { origin: this.origins, credentials: true },
      // WebSocket diutamakan; long-polling sebagai cadangan bila WebSocket diblokir jaringan.
      transports: ['websocket', 'polling'],
    } as ServerOptions);
  }
}
