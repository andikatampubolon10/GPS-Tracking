import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Role } from '@gps/shared';
import type { AccessTokenPayload, AuthUser } from './auth.types';
import { IS_PUBLIC, ROLES_KEY } from './decorators';

/**
 * Guard global: semua endpoint butuh access token kecuali yang diberi @Public().
 * Bila endpoint diberi @Roles(...), role user harus cocok.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest();
    const token = extractBearer(req.headers?.authorization);
    if (!token) throw new UnauthorizedException('Token tidak ada');

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
    } catch {
      throw new UnauthorizedException('Token tidak valid atau kedaluwarsa');
    }

    const user: AuthUser = {
      id: payload.sub,
      role: payload.role,
      sessionId: payload.sid,
      deviceId: payload.did,
    };
    req.user = user;

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, targets);
    if (roles && !roles.includes(user.role)) {
      throw new ForbiddenException('Role tidak diizinkan');
    }
    return true;
  }
}

export function extractBearer(header: unknown): string | undefined {
  if (typeof header !== 'string') return undefined;
  const [scheme, value] = header.split(' ');
  return scheme?.toLowerCase() === 'bearer' && value ? value : undefined;
}
