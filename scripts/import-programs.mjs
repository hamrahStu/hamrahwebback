// Usage: npm run import:programs -- <file.json> [--apply]
// Without --apply it only previews what would change. Nothing is ever deleted.
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { applyRows, diffRows, loadExisting, parseProgramsJson } from '../dist/imports/programs-import.js';

const [file, ...flags] = process.argv.slice(2);
if (!file) {
  console.error('Usage: npm run import:programs -- <file.json> [--apply]');
  process.exit(1);
}
const apply = flags.includes('--apply');

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { rows, errors } = parseProgramsJson(JSON.parse(readFileSync(file, 'utf8')));
if (errors.length) {
  console.error(`File has ${errors.length}+ problem(s); nothing imported:`);
  errors.forEach((e) => console.error('  -', e));
  process.exit(1);
}
const { changes, summary, samples } = diffRows(rows, await loadExisting(db));
console.log('Summary:', summary);
if (samples.new.length) console.log('New (sample):', samples.new);
if (samples.changed.length) console.log('Changed (sample):', JSON.stringify(samples.changed));
if (!apply) {
  console.log('\nPreview only. Re-run with --apply to write these changes.');
} else if (changes.length === 0) {
  console.log('\nNothing to change.');
} else {
  console.log(`\nWrote ${await applyRows(db, changes)} row(s).`);
}
