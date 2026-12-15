import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthenticationRegistry, JwtBearerProvider, type JwtClaims } from '@nestjs/authentication';
import type { Env } from '../config/env.js';
import { SupabaseService } from '../supabase/supabase.service.js';
import type { AuthUser, Role } from './auth-user.js';

/**
 * Verifies Supabase access tokens locally (signature via the project's public JWKS,
 * issuer, audience, expiry), then loads the user's role from `profiles`.
 * The role lives in our table, never in anything the user can edit.
 */
@Injectable()
export class SupabaseAuth extends JwtBearerProvider<AuthUser> {
  constructor(
    registry: AuthenticationRegistry,
    config: ConfigService<Env, true>,
    private readonly supabase: SupabaseService,
  ) {
    const url = config.get('SUPABASE_URL', { infer: true });
    super({
      jwks: `${url}/auth/v1/.well-known/jwks.json`,
      issuer: `${url}/auth/v1`,
      audience: 'authenticated',
      // Supabase stamps tokens with its own clock; a server clock a few seconds behind would
      // otherwise reject fresh tokens as "issued in the future".
      clockTolerance: '30s',
    });
    registry.registerProvider(this);
  }

  protected async validate(claims: JwtClaims): Promise<AuthUser | null> {
    if (!claims.sub) return null;
    const { data } = await this.supabase.admin
      .from('profiles')
      .select('role, full_name')
      .eq('id', claims.sub)
      .maybeSingle();
    if (!data) return null; // deleted user: reject the token
    return {
      id: claims.sub,
      email: (claims as JwtClaims & { email?: string }).email,
      role: data.role as Role,
      fullName: data.full_name,
    };
  }
}
