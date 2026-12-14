import {
  Body,
  Controller,
  Get,
  HttpCode,
  Headers,
  Patch,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Public } from '@nestjs/authentication';
import type { AuthUser } from './auth-user.js';
import { AuthService } from './auth.service.js';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  type LoginDto,
  type RegisterDto,
} from './auth.schemas.js';

// Brute-force protection: 10 attempts per minute per IP on credential endpoints.
const strict = { default: { limit: 10, ttl: 60_000 } };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle(strict)
  @Post('register')
  register(@Body({ schema: registerSchema }) dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Public()
  @Throttle(strict)
  @HttpCode(200)
  @Post('login')
  login(@Body({ schema: loginSchema }) dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Public()
  @Throttle(strict)
  @HttpCode(200)
  @Post('refresh')
  refresh(@Body({ schema: refreshSchema }) dto: { refreshToken: string }) {
    return this.auth.refresh(dto.refreshToken);
  }

  @ApiBearerAuth()
  @HttpCode(204)
  @Post('logout')
  async logout(@Headers('authorization') authorization?: string) {
    const token = authorization?.replace(/^Bearer /i, '');
    if (!token) throw new UnauthorizedException();
    await this.auth.logout(token);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(200)
  @Post('forgot-password')
  forgotPassword(@Body({ schema: forgotPasswordSchema }) dto: { email: string }) {
    return this.auth.forgotPassword(dto.email);
  }

  /** Set a new password for the signed-in user (also used after a reset-link login). */
  @ApiBearerAuth()
  @HttpCode(204)
  @Patch('password')
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body({ schema: changePasswordSchema }) dto: { password: string },
  ) {
    await this.auth.changePassword(user.id, dto.password);
  }

  @ApiBearerAuth()
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return user;
  }
}
