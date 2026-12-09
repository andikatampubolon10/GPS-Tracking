import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  type AuthTokens,
  type ConsentRequest,
  type DeviceInfo,
  type LoginRequest,
  type LoginResponse,
  PRIVACY_POLICY_VERSION,
  ROLE_FOR_CLIENT,
  type User,
} from '@gps/shared';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { ENV, type Env } from '../config/env';
import type { Database } from '../db/client';
import { DB } from '../db/db.module';
import { devices, sessions, type UserRow, users } from '../db/schema';
import { toUserDto } from '../users/user.mapper';
import type { AccessTokenPayload, AuthUser } from './auth.types';
import { hashPassword, verifyPassword } from './password';
import { generateRefreshToken, hashToken } from './tokens';

/**
 * Bila refresh token lama dipakai lagi dalam jendela ini setelah dirotasi, dianggap
 * balapan biasa (mis. dua request refresh bersamaan dari HP), bukan pencurian token.
 */
const REUSE_GRACE_MS = 60_000;

const INVALID_CREDENTIALS = 'Email atau password salah';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private dummyHash?: Promise<string>;

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly jwt: JwtService,
  ) {}

  async login(req: LoginRequest): Promise<LoginResponse> {
    const email = req.email.toLowerCase();
    const [user] = await this.db.select().from(users).where(eq(users.email, email)).limit(1);

    // Selalu jalankan verifikasi agar waktu respons tidak membocorkan email yang terdaftar.
    const hash = user?.passwordHash ?? (await this.getDummyHash());
    const passwordOk = await verifyPassword(hash, req.password);
    if (!user || !passwordOk) throw new UnauthorizedException(INVALID_CREDENTIALS);
    if (!user.isActive) throw new ForbiddenException('Akun dinonaktifkan');

    // W-01: admin hanya lewat web, kurir hanya lewat mobile.
    if (user.role !== ROLE_FOR_CLIENT[req.client]) {
      throw new ForbiddenException(
        user.role === 'courier'
          ? 'Akun kurir tidak bisa masuk ke dashboard'
          : 'Akun admin tidak bisa dipakai di aplikasi kurir',
      );
    }

    const deviceId =
      req.client === 'mobile' && req.device ? await this.upsertDevice(user.id, req.device) : undefined;

    const tokens = await this.createSession(user, deviceId);
    return { ...tokens, user: toUserDto(user), consentRequired: this.consentRequired(user) };
  }

  async refresh(refreshToken: string): Promise<AuthTokens> {
    const tokenHash = hashToken(refreshToken);
    const now = new Date();

    // Klaim token secara atomik: hanya satu request yang bisa merotasi token yang sama.
    const [claimed] = await this.db
      .update(sessions)
      .set({ revokedAt: now })
      .where(
        and(eq(sessions.tokenHash, tokenHash), isNull(sessions.revokedAt), gt(sessions.expiresAt, now)),
      )
      .returning();

    if (!claimed) {
      await this.handleInvalidRefresh(tokenHash, now);
      throw new UnauthorizedException('Refresh token tidak valid');
    }

    const [user] = await this.db.select().from(users).where(eq(users.id, claimed.userId)).limit(1);
    if (!user || !user.isActive) throw new UnauthorizedException('Akun tidak aktif');

    const next = await this.createSession(user, claimed.deviceId ?? undefined);
    await this.db
      .update(sessions)
      .set({ replacedBy: next.sessionId })
      .where(eq(sessions.id, claimed.id));

    const { sessionId: _sessionId, ...tokens } = next;
    return tokens;
  }

  /** Logout: cabut refresh token. Idempoten. */
  async logout(refreshToken: string): Promise<void> {
    await this.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.tokenHash, hashToken(refreshToken)), isNull(sessions.revokedAt)));
  }

  async recordConsent(auth: AuthUser, body: ConsentRequest): Promise<User> {
    if (body.policyVersion !== PRIVACY_POLICY_VERSION) {
      throw new ForbiddenException(
        `Versi kebijakan tidak sesuai, versi berlaku: ${PRIVACY_POLICY_VERSION}`,
      );
    }
    const [row] = await this.db
      .update(users)
      .set({
        consentAcceptedAt: new Date(),
        consentPolicyVersion: body.policyVersion,
        updatedAt: new Date(),
      })
      .where(eq(users.id, auth.id))
      .returning();
    if (!row) throw new UnauthorizedException();
    return toUserDto(row);
  }

  async me(auth: AuthUser): Promise<User & { consentRequired: boolean }> {
    const [row] = await this.db.select().from(users).where(eq(users.id, auth.id)).limit(1);
    if (!row || !row.isActive) throw new UnauthorizedException();
    return { ...toUserDto(row), consentRequired: this.consentRequired(row) };
  }

  private consentRequired(user: UserRow): boolean {
    return (
      user.role === 'courier' &&
      (user.consentAcceptedAt === null || user.consentPolicyVersion !== PRIVACY_POLICY_VERSION)
    );
  }

  private async upsertDevice(userId: string, info: DeviceInfo): Promise<string> {
    const values = {
      model: info.model ?? null,
      androidVersion: info.androidVersion ?? null,
      appVersion: info.appVersion ?? null,
      fcmToken: info.fcmToken ?? null,
      lastSeenAt: new Date(),
    };
    const [row] = await this.db
      .insert(devices)
      .values({ userId, installationId: info.installationId, ...values })
      .onConflictDoUpdate({ target: [devices.userId, devices.installationId], set: values })
      .returning({ id: devices.id });
    return row!.id;
  }

  private async createSession(
    user: UserRow,
    deviceId: string | undefined,
  ): Promise<AuthTokens & { sessionId: string }> {
    const refreshToken = generateRefreshToken();
    const expiresAt = new Date(Date.now() + this.env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
    const [session] = await this.db
      .insert(sessions)
      .values({ userId: user.id, deviceId: deviceId ?? null, tokenHash: hashToken(refreshToken), expiresAt })
      .returning({ id: sessions.id });

    const payload: AccessTokenPayload = { sub: user.id, role: user.role, sid: session!.id };
    if (deviceId) payload.did = deviceId;
    const accessToken = await this.jwt.signAsync(payload);

    return {
      sessionId: session!.id,
      accessToken,
      refreshToken,
      accessTokenExpiresAt: new Date(Date.now() + this.env.JWT_ACCESS_TTL_SECONDS * 1000).toISOString(),
    };
  }

  /**
   * Token tidak bisa diklaim. Bila token itu sudah dirotasi cukup lama lalu dipakai lagi,
   * kemungkinan dicuri: cabut semua sesi user tersebut.
   */
  private async handleInvalidRefresh(tokenHash: string, now: Date): Promise<void> {
    const [old] = await this.db
      .select()
      .from(sessions)
      .where(eq(sessions.tokenHash, tokenHash))
      .limit(1);
    if (!old?.revokedAt || !old.replacedBy) return;
    if (now.getTime() - old.revokedAt.getTime() <= REUSE_GRACE_MS) return;

    this.logger.warn(`Refresh token lama dipakai ulang untuk user ${old.userId}; semua sesi dicabut`);
    await this.db
      .update(sessions)
      .set({ revokedAt: now })
      .where(and(eq(sessions.userId, old.userId), isNull(sessions.revokedAt)));
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= hashPassword('dummy-password-for-timing');
    return this.dummyHash;
  }
}
