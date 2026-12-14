import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Session } from '@supabase/supabase-js';
import type { Env } from '../config/env.js';
import { SupabaseService } from '../supabase/supabase.service.js';
import type { LoginDto, RegisterDto } from './auth.schemas.js';

function sessionPayload(session: Session) {
  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    expiresAt: session.expires_at,
    tokenType: 'Bearer' as const,
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  private get webOrigin(): string {
    return this.config.get('WEB_ORIGIN', { infer: true }).split(',')[0]!.trim();
  }

  async register(dto: RegisterDto) {
    const { error } = await this.supabase.anonClient().auth.signUp({
      email: dto.email,
      password: dto.password,
      options: {
        data: { full_name: dto.fullName },
        emailRedirectTo: `${this.webOrigin}/auth/confirmed`,
      },
    });
    if (error) {
      if (error.code === 'weak_password') throw new BadRequestException(error.message);
      if (error.status === 429 || error.code === 'over_email_send_rate_limit') {
        throw new BadRequestException('Too many emails sent. Please try again later.');
      }
      throw new BadRequestException('Could not create the account');
    }
    // Same answer whether or not the email already exists (no account enumeration).
    return { message: 'If this email can be registered, a confirmation link has been sent.' };
  }

  async login(dto: LoginDto) {
    const { data, error } = await this.supabase.anonClient().auth.signInWithPassword(dto);
    if (error || !data.session) {
      if (error?.code === 'email_not_confirmed') {
        throw new ForbiddenException('Please confirm your email before signing in');
      }
      throw new UnauthorizedException('Invalid email or password');
    }
    return sessionPayload(data.session);
  }

  async refresh(refreshToken: string) {
    const { data, error } = await this.supabase.anonClient().auth.refreshSession({
      refresh_token: refreshToken,
    });
    if (error || !data.session) throw new UnauthorizedException('Invalid refresh token');
    return sessionPayload(data.session);
  }

  async logout(accessToken: string) {
    // Revokes the user's refresh tokens (all sessions) on Supabase.
    await this.supabase.admin.auth.admin.signOut(accessToken, 'global');
  }

  async forgotPassword(email: string) {
    await this.supabase.anonClient().auth.resetPasswordForEmail(email, {
      redirectTo: `${this.webOrigin}/auth/reset-password`,
    });
    return { message: 'If an account exists for this email, a reset link has been sent.' };
  }

  async changePassword(userId: string, password: string) {
    const { error } = await this.supabase.admin.auth.admin.updateUserById(userId, { password });
    if (error) throw new BadRequestException(error.message);
  }
}
