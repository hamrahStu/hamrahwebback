import { diffUniversities, parseUniversitiesJson, type UniversityRow } from './universities-import.js';

const source = (over: Record<string, unknown> = {}) => ({
  univKey: 7, institutionName: 'BEYKOZ UNIVERSITY', officialSite: 'https://beykoz.edu.tr', admissionCalendar: '<p>dates</p>',
  languageExamSchedule: '', languageRequirements: '', applicationDocuments: '', depositPolicy: '', siblingBenefit: '',
  advancePaymentBenefit: '', paymentPlan: '', foundationProgram: '', nationKey: 1, nationName: 'ترکیه',
  municipalityKey: 1, municipalityName: 'استانبول',
  informationSections: [{ sectionKey: 1, heading: 'ویزا', details: '<p>x</p>' }],
  ...over,
});

describe('parseUniversitiesJson', () => {
  it('maps keys to columns and keeps every value as given', () => {
    const { rows, errors } = parseUniversitiesJson([source()]);
    expect(errors).toEqual([]);
    expect(rows[0]).toMatchObject({ univ_key: 7, admission_calendar: '<p>dates</p>', language_exam_schedule: '', municipality_name: 'استانبول' });
    expect(rows[0]!.information_sections).toEqual(source().informationSections);
  });
  it('rejects wrong types, non-arrays, empty files and duplicate keys', () => {
    expect(parseUniversitiesJson([source({ nationKey: '1' })]).errors[0]).toContain('nationKey');
    expect(parseUniversitiesJson({}).errors).toHaveLength(1);
    expect(parseUniversitiesJson([]).errors).toHaveLength(1);
    expect(parseUniversitiesJson([source(), source()]).errors[0]).toContain('duplicate');
  });
});

describe('diffUniversities', () => {
  const base = parseUniversitiesJson([source()]).rows;
  const existing = (rows: UniversityRow[]) => new Map(rows.map((r) => [r.univ_key, r]));
  it('detects new, changed and unchanged rows and never counts missing ones as changes', () => {
    expect(diffUniversities(base, existing(base)).summary).toMatchObject({ new: 0, changed: 0, unchanged: 1 });
    expect(diffUniversities(base, new Map()).summary).toMatchObject({ new: 1 });
    const edited = parseUniversitiesJson([source({ paymentPlan: '<p>new</p>' })]).rows;
    const d = diffUniversities(edited, existing(base));
    expect(d.summary).toMatchObject({ changed: 1 });
    expect(d.samples.changed[0]!.fields).toEqual(['payment_plan']);
    expect(diffUniversities([], existing(base)).summary).toMatchObject({ missingFromFile: 1, total: 0 });
  });
});
