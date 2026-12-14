import { loginSchema, registerSchema } from './auth.schemas.js';

describe('auth schemas', () => {
  it('normalises the email and accepts a valid registration', () => {
    const r = registerSchema.parse({ email: ' Student@Example.COM ', password: 'longenough1', fullName: 'Ali Reza' });
    expect(r.email).toBe('student@example.com');
  });
  it('rejects short passwords and bad emails', () => {
    expect(registerSchema.safeParse({ email: 'a@b.com', password: '1234567', fullName: 'Ali' }).success).toBe(false);
    expect(registerSchema.safeParse({ email: 'nope', password: 'longenough1', fullName: 'Ali' }).success).toBe(false);
  });
  it('rejects passwords over 72 chars', () => {
    expect(loginSchema.safeParse({ email: 'a@b.com', password: 'x'.repeat(73) }).success).toBe(false);
  });
});
