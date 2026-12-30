// Usage: node --env-file=.env scripts/upload-brand-asset.mjs <file.png> <name-in-bucket.png>
// Uploads one image to the public "brand" bucket and prints its public address.
// Example: the logo shown at the top of the sign-up / reset emails:
//   node --env-file=.env scripts/upload-brand-asset.mjs ./email-logo.png email-logo.png
// then put the printed address in backend/.env as EMAIL_LOGO_URL and run `npm run auth:emails`.
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const [file, name] = process.argv.slice(2);
if (!file || !name) { console.error('Usage: upload-brand-asset.mjs <file> <name>'); process.exit(1); }
const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) { console.error('SUPABASE_URL and SUPABASE_SECRET_KEY are required in .env'); process.exit(1); }
const type = name.endsWith('.png') ? 'image/png' : name.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
const db = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const { error } = await db.storage.from('brand').upload(name, readFileSync(file), { contentType: type, upsert: true, cacheControl: '31536000' });
if (error) { console.error('Upload failed:', error.message); process.exit(1); }
console.log(db.storage.from('brand').getPublicUrl(name).data.publicUrl);
