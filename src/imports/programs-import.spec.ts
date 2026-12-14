import { diffRows, parseProgramsJson, type ProgramRow } from './programs-import.js';

const source = (over: Record<string, unknown> = {}) => ({
  programId: 1, title: 'Computer Engineering', qualification: 'Bachelor', academicUnit: 'Engineering',
  instructionLanguage: '30% English', studyPeriod: '4', institutionId: 6, institution: 'BEYKENT UNIVERSITY',
  officialWebsite: '', country: 'Turkey', city: 'İstanbul', campusName: 'Taksim campus', location: 'x',
  currencyCode: 'USD', depositAmount: '1000', depositInfo: null, foundationFee: '1600', foundationInfo: null,
  remarks: '<p>HTML stays</p>', pricing: [{ priceId: 1, academicTerm: '2027 Spring', availability: 'Available' }],
  ...over,
});

describe('parseProgramsJson', () => {
  it('maps keys to columns and keeps every value exactly as given', () => {
    const { rows, errors } = parseProgramsJson([source()]);
    expect(errors).toEqual([]);
    expect(rows[0]).toMatchObject({
      program_id: 1, instruction_language: '30% English', official_website: '', study_period: '4',
      remarks: '<p>HTML stays</p>', campus_name: 'Taksim campus', deposit_info: null,
    });
    expect(rows[0]!.pricing).toEqual(source().pricing);
  });
  it('rejects wrong types instead of converting them', () => {
    const { rows, errors } = parseProgramsJson([source({ depositAmount: 1000 })]);
    expect(rows).toHaveLength(0);
    expect(errors[0]).toContain('depositAmount');
  });
  it('rejects non-arrays, empty files and duplicate programIds', () => {
    expect(parseProgramsJson({}).errors).toHaveLength(1);
    expect(parseProgramsJson([]).errors).toHaveLength(1);
    expect(parseProgramsJson([source(), source()]).errors[0]).toContain('duplicate');
  });
});

describe('diffRows', () => {
  const row = (over: Partial<ProgramRow> = {}) => parseProgramsJson([source()]).rows[0]! && { ...parseProgramsJson([source()]).rows[0]!, ...over };

  it('counts new, changed, unchanged and missing without deleting anything', () => {
    const existing = new Map([[1, row()], [2, row({ program_id: 2 })], [3, row({ program_id: 3 })]]);
    const incoming = [row(), row({ program_id: 2, title: 'Renamed' }), row({ program_id: 4 })];
    const d = diffRows(incoming, existing);
    expect(d.summary).toEqual({ total: 3, new: 1, changed: 1, unchanged: 1, missingFromFile: 1 });
    expect(d.changes.map((r) => r.program_id)).toEqual([2, 4]);
    expect(d.samples.changed[0]!.fields).toEqual(['title']);
  });
  it('ignores jsonb key order in pricing', () => {
    const a = row({ pricing: [{ priceId: 1, availability: 'Available' }] });
    const b = row({ pricing: [{ availability: 'Available', priceId: 1 }] });
    expect(diffRows([a], new Map([[1, b]])).summary.unchanged).toBe(1);
  });
});
