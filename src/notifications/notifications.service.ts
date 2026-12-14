import { Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service.js';

@Injectable()
export class NotificationsService {
  constructor(private readonly supabase: SupabaseService) {}

  /** Never throws: a failed notification must not break the action that triggered it. */
  async notify(userId: string, title: string, body: string | null, applicationId?: string) {
    await this.supabase.admin
      .from('notifications')
      .insert({ user_id: userId, title, body, application_id: applicationId ?? null });
  }

  async listMine(userId: string) {
    const [{ data, error }, { count }] = await Promise.all([
      this.supabase.admin
        .from('notifications')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(50),
      this.supabase.admin
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .is('read_at', null),
    ]);
    if (error) throw new Error(`Could not load notifications: ${error.message}`);
    return { data, unread: count ?? 0 };
  }

  async markRead(userId: string, id: string) {
    const { data, error } = await this.supabase.admin
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', userId)
      .is('read_at', null)
      .select('id')
      .maybeSingle();
    if (error) throw new Error(`Could not update the notification: ${error.message}`);
    if (!data) {
      // Either not yours/unknown (404) or already read (fine).
      const { data: own } = await this.supabase.admin
        .from('notifications').select('id').eq('id', id).eq('user_id', userId).maybeSingle();
      if (!own) throw new NotFoundException('Notification not found');
    }
  }

  async markAllRead(userId: string) {
    await this.supabase.admin
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', userId)
      .is('read_at', null);
  }
}
