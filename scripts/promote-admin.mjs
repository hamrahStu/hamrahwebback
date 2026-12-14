// Usage: npm run admin:set -- <email> [--demote]
import { createClient } from '@supabase/supabase-js';

const [email, flag] = process.argv.slice(2);
if (!email) {
  console.error('Usage: npm run admin:set -- <email> [--demote]');
  process.exit(1);
}
const role = flag === '--demote' ? 'student' : 'admin';
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

let user;
for (let page = 1; !user; page++) {
  const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
  if (error) throw error;
  user = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (data.users.length < 1000) break;
}
if (!user) {
  console.error(`No user with email ${email}. Register and confirm the email first.`);
  process.exit(1);
}
const { error } = await db.from('profiles').update({ role }).eq('id', user.id);
if (error) throw error;
console.log(`${email} is now: ${role}`);
