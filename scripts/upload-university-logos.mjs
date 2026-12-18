// Usage: npm run logos:upload -- <folder>      (files named <univ_key>.png | .jpg | .webp, e.g. 53.png)
// Uploads each logo to the private "university-logos" bucket and links it to the university.
// Existing logos are replaced. Universities without a file in the folder are left as they are.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';

const dir = process.argv[2];
if (!dir) { console.error('Usage: npm run logos:upload -- <folder>'); process.exit(1); }
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
const { data: unis, error } = await db.from('universities').select('univ_key,institution_name,logo_path');
if (error) throw new Error(error.message);
const known = new Map(unis.map((u) => [u.univ_key, u]));
let done = 0;
for (const f of readdirSync(dir).sort()) {
  const m = f.match(/^(\d+)\.(png|jpe?g|webp)$/i);
  if (!m) { console.log('skip (name must be <univ_key>.png|jpg|webp):', f); continue; }
  const key = Number(m[1]); const ext = m[2].toLowerCase().replace('jpeg', 'jpg');
  const uni = known.get(key);
  if (!uni) { console.log('skip (no university with key', key + '):', f); continue; }
  const path = `${key}.${ext}`;
  const up = await db.storage.from('university-logos').upload(path, readFileSync(join(dir, f)), { contentType: TYPES[ext], upsert: true });
  if (up.error) { console.log('FAILED', f, up.error.message); continue; }
  if (uni.logo_path && uni.logo_path !== path) await db.storage.from('university-logos').remove([uni.logo_path]);
  const r = await db.from('universities').update({ logo_path: path, logo_updated_at: new Date().toISOString() }).eq('univ_key', key);
  if (r.error) { console.log('FAILED', f, r.error.message); continue; }
  done++; console.log('ok', key, uni.institution_name);
}
console.log(`\n${done} logo(s) uploaded.`);
