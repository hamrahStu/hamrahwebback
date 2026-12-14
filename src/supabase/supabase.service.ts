import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../config/env.js';

const options = { auth: { persistSession: false, autoRefreshToken: false } };

@Injectable()
export class SupabaseService {
  /** Uses the secret key: BYPASSES row level security. Server-side work only. */
  readonly admin: SupabaseClient;

  constructor(private readonly config: ConfigService<Env, true>) {
    this.admin = createClient(
      this.config.get('SUPABASE_URL', { infer: true }),
      this.config.get('SUPABASE_SECRET_KEY', { infer: true }),
      options,
    );
  }

  /** A fresh publishable-key client (one per call so sessions never leak between users). */
  anonClient(): SupabaseClient {
    return createClient(
      this.config.get('SUPABASE_URL', { infer: true }),
      this.config.get('SUPABASE_PUBLISHABLE_KEY', { infer: true }),
      options,
    );
  }
}
