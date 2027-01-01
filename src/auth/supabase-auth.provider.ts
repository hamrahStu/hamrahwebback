import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthenticationRegistry, JwtBearerProvider, type JwtClaims } from '@nestjs/authentication';
import type { Env } from '../config/env.js';
import { SupabaseService } from '../supabase/supabase.service.js';
import { SwrCache } from '../common/swr-cache.js';
import type { AuthUser, Role } from './auth-user.js';

// Role/name lookups are kept for 20 s so a page that fires several requests asks the database once.
// (A role change or a deleted account therefore takes up to 20 s to be noticed; for an admin the check is always fresh after 20 s.)
const PROFILE_TTL_MS = 20_000;
type Profile = { role: string; full_name: string | null } | null;

/**
 * Verifies Supabase access tokens locally (signature via the project's public JWKS,
 * issuer, audience, expiry), then loads the user's role from `profiles`.
 * The role lives in our table, never in anything the user can edit.
 */
@Injectable()
export class SupabaseAuth extends JwtBearerProvider<AuthUser> {
  private readonly profiles = new SwrCache<Profile>(PROFILE_TTL_MS, 500);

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
    const sub = claims.sub;
    const data = await this.profiles.get(sub, async () => {
      const { data: row } = await this.supabase.admin.from('profiles').select('role, full_name').eq('id', sub).maybeSingle();
      return row;
    }, (cached) => cached?.role === 'admin');
    if (!data) return null; // deleted user: reject the token
    return {
      id: claims.sub,
      email: (claims as JwtClaims & { email?: string }).email,
      role: data.role as Role,
      fullName: data.full_name,
    };
  }
}
