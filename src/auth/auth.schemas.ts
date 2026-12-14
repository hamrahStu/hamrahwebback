import { z } from 'zod';

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
// Supabase allows 6; we require more. bcrypt-style limit is 72 bytes.
const password = z.string().min(8, 'Password must be at least 8 characters').max(72);

export const registerSchema = z.object({
  email,
  password,
  fullName: z.string().trim().min(2).max(100),
});
export const loginSchema = z.object({ email, password: z.string().min(1).max(72) });
export const refreshSchema = z.object({ refreshToken: z.string().min(10).max(2048) });
export const forgotPasswordSchema = z.object({ email });
export const changePasswordSchema = z.object({ password });

export type RegisterDto = z.infer<typeof registerSchema>;
export type LoginDto = z.infer<typeof loginSchema>;
