import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

/**
 * Core of the programs JSON import. Framework-free so the HTTP API and the CLI share it.
 * RULE: source values are copied as-is. Nothing is trimmed, cleaned, renamed or coerced;
 * a value of an unexpected type is reported as an error instead of being converted.
 */

const str = z.string();
const strOrNull = z.string().nullable();

const sourceProgram = z.object({
  programId: z.number().int(),
  title: strOrNull,
  qualification: strOrNull,
  academicUnit: strOrNull,
  instructionLanguage: strOrNull,
  studyPeriod: strOrNull,
  institutionId: z.number().int().nullable(),
  institution: strOrNull,
  officialWebsite: strOrNull,
  country: strOrNull,
  city: strOrNull,
  campusName: strOrNull,
  location: strOrNull,
  currencyCode: strOrNull,
  depositAmount: strOrNull,
  depositInfo: strOrNull,
  foundationFee: strOrNull,
  foundationInfo: strOrNull,
  remarks: strOrNull,
  pricing: z.array(z.record(str, z.unknown())).nullable(),
});

export interface ProgramRow {
  program_id: number;
  title: string | null;
  qualification: string | null;
  academic_unit: string | null;
  instruction_language: string | null;
  study_period: string | null;
  institution_id: number | null;
  institution: string | null;
  official_website: string | null;
  country: string | null;
  city: string | null;
  campus_name: string | null;
  location: string | null;
  currency_code: string | null;
  deposit_amount: string | null;
  deposit_info: string | null;
  foundation_fee: string | null;
  foundation_info: string | null;
  remarks: string | null;
  pricing: unknown[] | null;
}

export const ROW_COLUMNS = [
  'program_id', 'title', 'qualification', 'academic_unit', 'instruction_language',
  'study_period', 'institution_id', 'institution', 'official_website', 'country', 'city',
  'campus_name', 'location', 'currency_code', 'deposit_amount', 'deposit_info',
  'foundation_fee', 'foundation_info', 'remarks', 'pricing',
] as const satisfies readonly (keyof ProgramRow)[];

export interface ParseResult {
  rows: ProgramRow[];
  errors: string[];
}

const MAX_ERRORS = 50;

/** Validate the uploaded JSON and map camelCase keys to the table's snake_case columns. */
export function parseProgramsJson(raw: unknown): ParseResult {
  const errors: string[] = [];
  if (!Array.isArray(raw)) {
    return { rows: [], errors: ['The JSON file must contain an array of programs.'] };
  }
  const rows: ProgramRow[] = [];
  const seen = new Set<number>();
  raw.forEach((item, index) => {
    const parsed = sourceProgram.safeParse(item);
    if (!parsed.success) {
      if (errors.length < MAX_ERRORS) {
        const p = parsed.error.issues[0]!;
        errors.push(`Item #${index + 1}: ${p.path.join('.') || '(root)'} - ${p.message}`);
      }
      return;
    }
    const s = parsed.data;
    if (seen.has(s.programId)) {
      if (errors.length < MAX_ERRORS) errors.push(`Item #${index + 1}: duplicate programId ${s.programId}`);
      return;
    }
    seen.add(s.programId);
    rows.push({
      program_id: s.programId,
      title: s.title,
      qualification: s.qualification,
      academic_unit: s.academicUnit,
      instruction_language: s.instructionLanguage,
      study_period: s.studyPeriod,
      institution_id: s.institutionId,
      institution: s.institution,
      official_website: s.officialWebsite,
      country: s.country,
      city: s.city,
      campus_name: s.campusName,
      location: s.location,
      currency_code: s.currencyCode,
      deposit_amount: s.depositAmount,
      deposit_info: s.depositInfo,
      foundation_fee: s.foundationFee,
      foundation_info: s.foundationInfo,
      remarks: s.remarks,
      pricing: s.pricing,
    });
  });
  if (rows.length === 0 && errors.length === 0) errors.push('The file contains no programs.');
  return { rows, errors };
}

/** Stable JSON text (sorted keys) so jsonb key re-ordering by Postgres never looks like a change. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export interface DiffResult {
  /** Rows to insert or update (what an apply would write). */
  changes: ProgramRow[];
  summary: {
    total: number;
    new: number;
    changed: number;
    unchanged: number;
    /** In the database but absent from this file. They are NOT deleted. */
    missingFromFile: number;
  };
  /** A few examples for the preview screen. */
  samples: {
    new: { programId: number; title: string | null }[];
    changed: { programId: number; title: string | null; fields: string[] }[];
  };
}

export function diffRows(incoming: ProgramRow[], existing: Map<number, ProgramRow>): DiffResult {
  const changes: ProgramRow[] = [];
  const samples: DiffResult['samples'] = { new: [], changed: [] };
  let created = 0;
  let changed = 0;
  let unchanged = 0;
  const incomingIds = new Set<number>();

  for (const row of incoming) {
    incomingIds.add(row.program_id);
    const current = existing.get(row.program_id);
    if (!current) {
      created++;
      changes.push(row);
      if (samples.new.length < 5) samples.new.push({ programId: row.program_id, title: row.title });
      continue;
    }
    const fields = ROW_COLUMNS.filter((c) => canonical(row[c]) !== canonical(current[c]));
    if (fields.length === 0) {
      unchanged++;
    } else {
      changed++;
      changes.push(row);
      if (samples.changed.length < 5) {
        samples.changed.push({ programId: row.program_id, title: row.title, fields });
      }
    }
  }
  let missingFromFile = 0;
  for (const id of existing.keys()) if (!incomingIds.has(id)) missingFromFile++;

  return {
    changes,
    samples,
    summary: { total: incoming.length, new: created, changed, unchanged, missingFromFile },
  };
}

const PAGE = 1000;

export async function loadExisting(db: SupabaseClient): Promise<Map<number, ProgramRow>> {
  const map = new Map<number, ProgramRow>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from('programs')
      .select(ROW_COLUMNS.join(','))
      .order('program_id')
      .range(from, from + PAGE - 1)
      .overrideTypes<ProgramRow[]>();
    if (error) throw new Error(`Could not read programs: ${error.message}`);
    for (const r of data) map.set(r.program_id, r);
    if (data.length < PAGE) break;
  }
  return map;
}

/** Insert/update by program_id. Never deletes. */
export async function applyRows(db: SupabaseClient, rows: ProgramRow[]): Promise<number> {
  const CHUNK = 500;
  let written = 0;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const { error } = await db.from('programs').upsert(chunk, { onConflict: 'program_id' });
    if (error) throw new Error(`Import failed after ${written} rows: ${error.message}`);
    written += chunk.length;
  }
  return written;
}
