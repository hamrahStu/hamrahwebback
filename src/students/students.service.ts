import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { SupabaseService } from '../supabase/supabase.service.js';
import { type DetailsDto } from './students.schemas.js';

type Row = Record<string, unknown>;

@Injectable()
export class StudentsService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async getMine(userId: string) {
    const [profile, details, user] = await Promise.all([
      this.supabase.admin.from('profiles').select('full_name,phone').eq('id', userId).maybeSingle(),
      this.supabase.admin.from('student_details').select('*').eq('user_id', userId).maybeSingle(),
      this.supabase.admin.auth.admin.getUserById(userId),
    ]);
    if (profile.error) throw new Error(`Could not load the profile: ${profile.error.message}`);
    if (details.error) throw new Error(`Could not load the details: ${details.error.message}`);
    return {
      email: user.data.user?.email ?? null,
      full_name: (profile.data?.full_name as string | null) ?? null,
      phone: (profile.data?.phone as string | null) ?? null,
      details: details.data as Row | null,
    };
  }

  async updateMine(userId: string, dto: DetailsDto) {
    const { phone, ...rest } = dto;
    const detailFields = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
    if (phone === undefined && Object.keys(detailFields).length === 0) {
      throw new BadRequestException('Nothing to update');
    }
    if (phone !== undefined) {
      const { error } = await this.supabase.admin.from('profiles').update({ phone }).eq('id', userId);
      if (error) throw new Error(`Could not save the phone number: ${error.message}`);
    }
    if (Object.keys(detailFields).length) {
      const { error } = await this.supabase.admin
        .from('student_details')
        .upsert({ user_id: userId, ...detailFields }, { onConflict: 'user_id' });
      if (error) throw new Error(`Could not save the details: ${error.message}`);
    }
    return this.getMine(userId);
  }

  /** Names of required fields that are still empty. */
  async missingDetails(userId: string): Promise<string[]> {
    const me = await this.getMine(userId);
    const values: Row = { phone: me.phone, ...me.details };
    const required = this.config.get('REQUIRED_DETAILS', { infer: true });
    return required.filter((f) => values[f] === null || values[f] === undefined || values[f] === '');
  }
}
