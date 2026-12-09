import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import {
  type CreateUserRequest,
  createUserSchema,
  type ListUsersQuery,
  listUsersQuerySchema,
  type ResetPasswordRequest,
  resetPasswordSchema,
  type UpdateUserRequest,
  updateUserSchema,
} from '@gps/shared';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { UsersService } from './users.service';

const idParam = { schema: z.uuid() };

@Roles('admin')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(@Query({ schema: listUsersQuerySchema }) query: ListUsersQuery) {
    return this.users.list(query);
  }

  @Post()
  create(@Body({ schema: createUserSchema }) body: CreateUserRequest) {
    return this.users.create(body);
  }

  /** Ubah nama/telepon, atau aktifkan/nonaktifkan akun. */
  @Patch(':id')
  update(
    @CurrentUser() auth: AuthUser,
    @Param('id', idParam) id: string,
    @Body({ schema: updateUserSchema }) body: UpdateUserRequest,
  ) {
    return this.users.update(auth, id, body);
  }

  @Post(':id/reset-password')
  @HttpCode(204)
  async resetPassword(@Param('id', idParam) id: string, @Body({ schema: resetPasswordSchema }) body: ResetPasswordRequest) {
    await this.users.resetPassword(id, body.password);
  }
}
