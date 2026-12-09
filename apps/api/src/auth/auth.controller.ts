import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import {
  type ConsentRequest,
  consentRequestSchema,
  type LoginRequest,
  loginRequestSchema,
  type LogoutRequest,
  logoutRequestSchema,
  type RefreshRequest,
  refreshRequestSchema,
} from '@gps/shared';
import { AuthService } from './auth.service';
import type { AuthUser } from './auth.types';
import { CurrentUser, Public, Roles } from './decorators';

@Controller('auth')
@UseGuards(ThrottlerGuard)
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  login(@Body({ schema: loginRequestSchema }) body: LoginRequest) {
    return this.auth.login(body);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body({ schema: refreshRequestSchema }) body: RefreshRequest) {
    return this.auth.refresh(body.refreshToken);
  }

  /** Publik agar HP tetap bisa logout walau access token sudah kedaluwarsa. */
  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Body({ schema: logoutRequestSchema }) body: LogoutRequest) {
    await this.auth.logout(body.refreshToken);
  }

  @Roles('courier')
  @Post('consent')
  @HttpCode(200)
  consent(@CurrentUser() user: AuthUser, @Body({ schema: consentRequestSchema }) body: ConsentRequest) {
    return this.auth.recordConsent(user, body);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user);
  }
}
