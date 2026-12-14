import { z } from 'zod';
import { DETAIL_FIELD_NAMES } from '../students/students.schemas.js';

const envSchema = z.object({
  PORT: z.coerce.number().int().default(4000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  // Browser origin(s) allowed to call this API (the Next.js site). Comma-separated.
  WEB_ORIGIN: z.string().min(1).default('http://localhost:3000'),
  SUPABASE_URL: z.url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  SUPABASE_SECRET_KEY: z.string().min(1),
  // Documents a student must upload before submitting. Comma-separated document types;
  // set to an empty value to require none.
  REQUIRED_DOCUMENTS: z
    .string()
    .default('passport,diploma,transcript,language_certificate')
    .transform((v) => v.split(',').map((x) => x.trim()).filter(Boolean))
    .pipe(z.array(z.enum(['passport', 'diploma', 'transcript', 'language_certificate', 'photo', 'other']))),
  // Student detail fields that must be filled before submitting (comma-separated field names,
  // e.g. "phone,first_name,last_name"). Empty = none required; the wizard is then fully optional.
  REQUIRED_DETAILS: z
    .string()
    .default('phone,first_name,last_name,birth_date,nationality,gender,passport_number,country_of_residence,last_degree,gpa,previous_major,graduation_year')
    .transform((v) => v.split(',').map((x) => x.trim()).filter(Boolean))
    .pipe(z.array(z.enum(DETAIL_FIELD_NAMES))),
  // Number of reverse proxies in front of the API (so rate limiting sees the real client IP).
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
});

export type Env = z.infer<typeof envSchema>;

/** Used by ConfigModule: fail fast at startup if anything is missing/invalid. */
export function validateEnv(config: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration -> ${problems}`);
  }
  return parsed.data;
}
