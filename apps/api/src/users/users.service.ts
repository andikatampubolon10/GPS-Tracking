import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { CreateUserRequest, ListUsersQuery, UpdateUserRequest, User } from '@gps/shared';
import { and, asc, eq, ilike, isNull, or, type SQL } from 'drizzle-orm';
import type { AuthUser } from '../auth/auth.types';
import { hashPassword } from '../auth/password';
import type { Database } from '../db/client';
import { DB } from '../db/db.module';
import { sessions, users } from '../db/schema';
import { AreaTracker } from '../geofences/area-tracker.service';
import { LiveStore } from '../live/live-store.service';
import { toUserDto } from './user.mapper';

/** Kelola akun kurir dan admin (W-06, B-03 di PRD: tambah, nonaktifkan, reset password). */
@Injectable()
export class UsersService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly live: LiveStore,
    private readonly areas: AreaTracker,
  ) {}

  async list(query: ListUsersQuery): Promise<User[]> {
    const filters: SQL[] = [];
    if (query.role) filters.push(eq(users.role, query.role));
    if (query.q) {
      const pattern = `%${query.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      filters.push(or(ilike(users.name, pattern), ilike(users.email, pattern), ilike(users.phone, pattern))!);
    }
    const rows = await this.db
      .select()
      .from(users)
      .where(filters.length ? and(...filters) : undefined)
      .orderBy(asc(users.role), asc(users.name));
    return rows.map(toUserDto);
  }

  async create(body: CreateUserRequest): Promise<User> {
    try {
      const [row] = await this.db
        .insert(users)
        .values({
          name: body.name,
          email: body.email.toLowerCase(),
          phone: body.phone || null,
          role: body.role,
          passwordHash: await hashPassword(body.password),
        })
        .returning();
      return toUserDto(row!);
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException('Email sudah dipakai akun lain');
      throw err;
    }
  }

  async update(auth: AuthUser, id: string, body: UpdateUserRequest): Promise<User> {
    if (body.isActive === false && id === auth.id) {
      throw new BadRequestException('Tidak bisa menonaktifkan akun sendiri');
    }
    const [row] = await this.db
      .update(users)
      .set({
        ...(body.name !== undefined && { name: body.name }),
        ...(body.phone !== undefined && { phone: body.phone || null }),
        ...(body.isActive !== undefined && { isActive: body.isActive }),
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();
    if (!row) throw new NotFoundException('Akun tidak ditemukan');

    // Akun nonaktif tidak bisa memperpanjang sesi; aplikasi kurir akan logout dan berhenti tracking.
    if (body.isActive === false) {
      await this.revokeSessions(id);
      if (row.role === 'courier') await Promise.all([this.live.forget(id), this.areas.forgetCourier(id)]);
    }
    return toUserDto(row);
  }

  /** Password baru langsung berlaku; semua sesi akun itu dicabut sehingga harus login ulang. */
  async resetPassword(id: string, password: string): Promise<void> {
    const [row] = await this.db
      .update(users)
      .set({ passwordHash: await hashPassword(password), updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning({ id: users.id });
    if (!row) throw new NotFoundException('Akun tidak ditemukan');
    await this.revokeSessions(id);
  }

  private async revokeSessions(userId: string): Promise<void> {
    await this.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
  }
}

function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === '23505' || e?.cause?.code === '23505';
}
