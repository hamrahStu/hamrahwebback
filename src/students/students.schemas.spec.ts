import { detailsSchema } from './students.schemas.js';

describe('detailsSchema', () => {
  it('accepts a partial step and turns empty strings into null', () => {
    const r = detailsSchema.parse({ first_name: ' Ali ', address: '   ' });
    expect(r.first_name).toBe('Ali');
    expect(r.address).toBeNull();
    expect(r.last_name).toBeUndefined();
  });
  it('rejects impossible values', () => {
    expect(detailsSchema.safeParse({ birth_date: '2999-01-01' }).success).toBe(false);
    expect(detailsSchema.safeParse({ birth_date: '1990-13-40' }).success).toBe(false);
    expect(detailsSchema.safeParse({ gpa: 120 }).success).toBe(false);
    expect(detailsSchema.safeParse({ graduation_year: 1800 }).success).toBe(false);
    expect(detailsSchema.safeParse({ gender: 'x' }).success).toBe(false);
    expect(detailsSchema.safeParse({ phone: 'abc' }).success).toBe(false);
  });
  it('ignores unknown fields such as a role or user id', () => {
    const r = detailsSchema.parse({ first_name: 'Ali', role: 'admin', user_id: 'x' }) as Record<string, unknown>;
    expect(r.role).toBeUndefined();
    expect(r.user_id).toBeUndefined();
  });
});
