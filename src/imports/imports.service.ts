import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ProgramsService } from '../programs/programs.service.js';
import { SupabaseService } from '../supabase/supabase.service.js';
import {
  applyRows,
  diffRows,
  loadExisting,
  parseProgramsJson,
  type DiffResult,
  type ProgramRow,
} from './programs-import.js';

const LIST_COLUMNS = 'id,status,summary,created_by,created_at,applied_at';

@Injectable()
export class ImportsService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly programs: ProgramsService,
  ) {}

  /** Step 1: validate the uploaded file and store a preview. Writes nothing to `programs`. */
  async preview(userId: string, fileName: string, buffer: Buffer) {
    let json: unknown;
    try {
      json = JSON.parse(buffer.toString('utf8'));
    } catch {
      throw new BadRequestException('The file is not valid JSON');
    }
    const { rows, errors } = parseProgramsJson(json);
    if (errors.length) throw new BadRequestException({ message: 'Invalid programs file', errors });

    const existing = await loadExisting(this.supabase.admin);
    const { changes, summary, samples } = diffRows(rows, existing);
    if (changes.length === 0) {
      return { batchId: null, summary, samples, message: 'No changes: the database already matches this file.' };
    }

    const { data, error } = await this.supabase.admin
      .from('import_batches')
      .insert({
        created_by: userId,
        status: 'pending',
        payload: changes, // only the rows that would be written
        summary: { fileName, ...summary, samples },
      })
      .select('id')
      .single();
    if (error) throw new Error(`Could not save the import preview: ${error.message}`);
    return { batchId: data.id as string, summary, samples };
  }

  /** Step 2: write a previewed batch into `programs`. Claimed atomically, so it runs only once. */
  async apply(batchId: string) {
    const { data: claimed, error } = await this.supabase.admin
      .from('import_batches')
      .update({ status: 'applied', applied_at: new Date().toISOString() })
      .eq('id', batchId)
      .eq('status', 'pending')
      .select('payload')
      .maybeSingle();
    if (error) throw new Error(`Could not start the import: ${error.message}`);
    if (!claimed) {
      await this.get(batchId); // 404 if unknown
      throw new ConflictException('This import was already applied or rejected');
    }
    try {
      const written = await applyRows(this.supabase.admin, claimed.payload as ProgramRow[]);
      this.programs.invalidateCache();
      return { batchId, status: 'applied', written };
    } catch (e) {
      // Put it back so the admin can retry; upserts are idempotent.
      await this.supabase.admin
        .from('import_batches')
        .update({ status: 'pending', applied_at: null })
        .eq('id', batchId);
      throw e;
    }
  }

  async reject(batchId: string) {
    const { data, error } = await this.supabase.admin
      .from('import_batches')
      .update({ status: 'rejected' })
      .eq('id', batchId)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();
    if (error) throw new Error(`Could not reject the import: ${error.message}`);
    if (!data) {
      await this.get(batchId);
      throw new ConflictException('This import was already applied or rejected');
    }
    return { batchId, status: 'rejected' };
  }

  async list() {
    const { data, error } = await this.supabase.admin
      .from('import_batches')
      .select(LIST_COLUMNS)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw new Error(`Could not list imports: ${error.message}`);
    return data;
  }

  async get(batchId: string) {
    const { data, error } = await this.supabase.admin
      .from('import_batches')
      .select(LIST_COLUMNS)
      .eq('id', batchId)
      .maybeSingle();
    if (error) throw new Error(`Could not read the import: ${error.message}`);
    if (!data) throw new NotFoundException('Import not found');
    return data;
  }
}

export type { DiffResult };
