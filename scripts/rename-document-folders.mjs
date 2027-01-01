// One-off, safe re-organiser: moves files that still sit in "<student id>/<application id>/<uuid>.ext" into the readable
// layout "<label>__<student id>/<application id>/<type>-<uuid>.ext" and updates application_documents.storage_path.
//   node --env-file=.env scripts/rename-document-folders.mjs          -> dry run (prints the plan, changes nothing)
//   node --env-file=.env scripts/rename-document-folders.mjs --apply  -> does it; every file is checked byte-for-byte afterwards
// Each file is: downloaded+hashed, moved, row updated, downloaded+hashed again; on any problem it is moved back.
import { createClient } from '@supabase/supabase-js'; import { createHash } from 'node:crypto';
const apply = process.argv.includes('--apply');
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const label = (t) => t.normalize('NFKD').replace(/[^ -~]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/g, '');
const sha = async (path) => { const { data, error } = await db.storage.from('documents').download(path); if (error) throw new Error(`download ${path}: ${error.message}`); return createHash('sha256').update(Buffer.from(await data.arrayBuffer())).digest('hex'); };
const { data: rows, error } = await db.from('application_documents').select('id,type,storage_path,application_id,applications(student_id)'); if (error) throw error;
let moved = 0;
for (const r of rows) {
  const [f1, appId, file] = r.storage_path.split('/'); const sid = r.applications.student_id;
  if (f1 !== sid || !file || r.storage_path.split('/').length !== 3) { console.log('skip (already readable or unusual):', r.id.slice(0, 8)); continue; }
  const { data: prof } = await db.from('profiles').select('full_name').eq('id', sid).single(); let l = label(prof.full_name ?? '');
  if (!l) { const u = await db.auth.admin.getUserById(sid); l = label((u.data.user?.email ?? '').split('@')[0] ?? ''); }
  const target = `${l ? l + '__' : ''}${sid}/${appId}/${r.type}-${file}`;
  console.log(`${apply ? 'MOVE' : 'plan'}: ${f1.slice(0, 8)}…/${appId.slice(0, 8)}…/${file.slice(0, 12)}…  ->  ${target.replace(sid, sid.slice(0, 8) + '…').replace(appId, appId.slice(0, 8) + '…').replace(file, file.slice(0, 12) + '…')}`);
  if (!apply) continue;
  const before = await sha(r.storage_path);
  const mv = await db.storage.from('documents').move(r.storage_path, target); if (mv.error) { console.log('  move failed, nothing changed:', mv.error.message); continue; }
  const up = await db.from('application_documents').update({ storage_path: target }).eq('id', r.id);
  let ok = !up.error; if (ok) { try { ok = (await sha(target)) === before; } catch { ok = false; } }
  if (!ok) { console.log('  CHECK FAILED -> moving back'); await db.from('application_documents').update({ storage_path: r.storage_path }).eq('id', r.id); await db.storage.from('documents').move(target, r.storage_path); continue; }
  moved++; console.log('  ok, identical bytes');
}
console.log(apply ? `done: ${moved} moved` : 'dry run only. Add --apply to do it.');
