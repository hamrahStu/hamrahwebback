import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { canonical } from './programs-import.js';

/**
 * Core of the universities JSON import (same rules as the programs import): source values are
 * copied as-is, nothing is cleaned or coerced, a value of an unexpected type is reported.
 * Rows are matched by univKey; rows missing from a file are never deleted.
 */

const strOrNull = z.string().nullable();

const sourceUniversity = z.object({
  univKey: z.number().int(),
  institutionName: strOrNull,
  officialSite: strOrNull,
  admissionCalendar: strOrNull,
  languageExamSchedule: strOrNull,
  languageRequirements: strOrNull,
  applicationDocuments: strOrNull,
  depositPolicy: strOrNull,
  siblingBenefit: strOrNull,
  advancePaymentBenefit: strOrNull,
  paymentPlan: strOrNull,
  foundationProgram: strOrNull,
  nationKey: z.number().int().nullable(),
  nationName: strOrNull,
  municipalityKey: z.number().int().nullable(),
  municipalityName: strOrNull,
  informationSections: z.array(z.record(z.string(), z.unknown())).nullable(),
});

export interface UniversityRow {
  univ_key: number;
  institution_name: string | null;
  official_site: string | null;
  admission_calendar: string | null;
  language_exam_schedule: string | null;
  language_requirements: string | null;
  application_documents: string | null;
  deposit_policy: string | null;
  sibling_benefit: string | null;
  advance_payment_benefit: string | null;
  payment_plan: string | null;
  foundation_program: string | null;
  nation_key: number | null;
  nation_name: string | null;
  municipality_key: number | null;
  municipality_name: string | null;
  information_sections: unknown[] | null;
}

export const UNIVERSITY_COLUMNS = [
  'univ_key', 'institution_name', 'official_site', 'admission_calendar', 'language_exam_schedule',
  'language_requirements', 'application_documents', 'deposit_policy', 'sibling_benefit',
  'advance_payment_benefit', 'payment_plan', 'foundation_program', 'nation_key', 'nation_name',
  'municipality_key', 'municipality_name', 'information_sections',
] as const satisfies readonly (keyof UniversityRow)[];

const MAX_ERRORS = 50;

export function parseUniversitiesJson(raw: unknown): { rows: UniversityRow[]; errors: string[] } {
  const errors: string[] = [];
  if (!Array.isArray(raw)) {
    return { rows: [], errors: ['The JSON file must contain an array of universities.'] };
  }
  const rows: UniversityRow[] = [];
  const seen = new Set<number>();
  raw.forEach((item, index) => {
    const parsed = sourceUniversity.safeParse(item);
    if (!parsed.success) {
      if (errors.length < MAX_ERRORS) {
        const p = parsed.error.issues[0]!;
        errors.push(`Item #${index + 1}: ${p.path.join('.') || '(root)'} - ${p.message}`);
      }
      return;
    }
    const s = parsed.data;
    if (seen.has(s.univKey)) {
      if (errors.length < MAX_ERRORS) errors.push(`Item #${index + 1}: duplicate univKey ${s.univKey}`);
      return;
    }
    seen.add(s.univKey);
    rows.push({
      univ_key: s.univKey,
      institution_name: s.institutionName,
      official_site: s.officialSite,
      admission_calendar: s.admissionCalendar,
      language_exam_schedule: s.languageExamSchedule,
      language_requirements: s.languageRequirements,
      application_documents: s.applicationDocuments,
      deposit_policy: s.depositPolicy,
      sibling_benefit: s.siblingBenefit,
      advance_payment_benefit: s.advancePaymentBenefit,
      payment_plan: s.paymentPlan,
      foundation_program: s.foundationProgram,
      nation_key: s.nationKey,
      nation_name: s.nationName,
      municipality_key: s.municipalityKey,
      municipality_name: s.municipalityName,
      information_sections: s.informationSections,
    });
  });
  if (rows.length === 0 && errors.length === 0) errors.push('The file contains no universities.');
  return { rows, errors };
}

export interface UniversityDiff {
  changes: UniversityRow[];
  summary: { total: number; new: number; changed: number; unchanged: number; missingFromFile: number };
  samples: {
    new: { univKey: number; institutionName: string | null }[];
    changed: { univKey: number; institutionName: string | null; fields: string[] }[];
  };
}

export function diffUniversities(incoming: UniversityRow[], existing: Map<number, UniversityRow>): UniversityDiff {
  const changes: UniversityRow[] = [];
  const samples: UniversityDiff['samples'] = { new: [], changed: [] };
  let created = 0;
  let changed = 0;
  let unchanged = 0;
  const incomingKeys = new Set<number>();

  for (const row of incoming) {
    incomingKeys.add(row.univ_key);
    const current = existing.get(row.univ_key);
    if (!current) {
      created++;
      changes.push(row);
      if (samples.new.length < 5) samples.new.push({ univKey: row.univ_key, institutionName: row.institution_name });
      continue;
    }
    const fields = UNIVERSITY_COLUMNS.filter((c) => canonical(row[c]) !== canonical(current[c]));
    if (fields.length === 0) {
      unchanged++;
    } else {
      changed++;
      changes.push(row);
      if (samples.changed.length < 5) {
        samples.changed.push({ univKey: row.univ_key, institutionName: row.institution_name, fields });
      }
    }
  }
  let missingFromFile = 0;
  for (const key of existing.keys()) if (!incomingKeys.has(key)) missingFromFile++;
  return { changes, samples, summary: { total: incoming.length, new: created, changed, unchanged, missingFromFile } };
}

export async function loadExistingUniversities(db: SupabaseClient): Promise<Map<number, UniversityRow>> {
  const { data, error } = await db
    .from('universities')
    .select(UNIVERSITY_COLUMNS.join(','))
    .order('univ_key')
    .overrideTypes<UniversityRow[]>();
  if (error) throw new Error(`Could not read universities: ${error.message}`);
  return new Map(data.map((r) => [r.univ_key, r]));
}

/** Insert/update by univ_key. Never deletes. */
export async function applyUniversities(db: SupabaseClient, rows: UniversityRow[]): Promise<number> {
  const CHUNK = 50; // rows carry large HTML text
  let written = 0;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const { error } = await db.from('universities').upsert(chunk, { onConflict: 'univ_key' });
    if (error) throw new Error(`Import failed after ${written} rows: ${error.message}`);
    written += chunk.length;
  }
  return written;
}
