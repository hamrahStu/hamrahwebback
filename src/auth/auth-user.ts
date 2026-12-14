export type Role = 'student' | 'admin';

/** What `@CurrentUser()` returns for an authenticated request. */
export interface AuthUser {
  id: string;
  email?: string;
  role: Role;
  fullName: string | null;
}
