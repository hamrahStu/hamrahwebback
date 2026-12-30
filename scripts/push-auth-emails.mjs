// Usage: npm run auth:emails            (needs SUPABASE_URL and SUPABASE_ACCESS_TOKEN in backend/.env)
// Sends the Persian sign-up / password-reset emails (supabase/templates/*.html) and subjects to the
// Supabase project. Only these fields are changed; every other auth setting is left as it is.
// Optional: EMAIL_LOGO_URL=https://.../logo.png in .env adds the logo above the brand name
// (it must be a public https address; email clients cannot load files from this computer).
import { readFileSync } from 'node:fs';

const { SUPABASE_URL, SUPABASE_ACCESS_TOKEN, EMAIL_LOGO_URL } = process.env;
if (!SUPABASE_URL || !SUPABASE_ACCESS_TOKEN) { console.error('SUPABASE_URL and SUPABASE_ACCESS_TOKEN are required in .env'); process.exit(1); }
const ref = new URL(SUPABASE_URL).hostname.split('.')[0];
// With a logo, the plain-text name (between the NAME markers) is dropped because the logo already says it.
// The logo sits on a white card: its navy lettering would disappear on the navy header.
const logo = EMAIL_LOGO_URL
  ? `<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:0 auto 14px auto;"><tr><td style="background:#ffffff;border-radius:18px;padding:12px 20px;"><img src="${EMAIL_LOGO_URL}" alt="همراه دانشجو | HD EDUCATION" width="170" style="display:block;width:170px;height:auto;border:0;"></td></tr></table>`
  : '';
const tpl = (name) => {
  let html = readFileSync(new URL(`../supabase/templates/${name}.html`, import.meta.url), 'utf8').replace('<!--LOGO-->', logo);
  if (EMAIL_LOGO_URL) html = html.replace(/<!--NAME-->[\s\S]*?<!--\/NAME-->/, '');
  return html.replace(/<!--\/?NAME-->/g, '');
};

const body = {
  mailer_subjects_confirmation: 'تأیید ایمیل شما در همراه دانشجو',
  mailer_templates_confirmation_content: tpl('confirmation'),
  mailer_subjects_recovery: 'بازیابی رمز عبور همراه دانشجو',
  mailer_templates_recovery_content: tpl('recovery'),
};
const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
  method: 'PATCH', headers: { Authorization: `Bearer ${SUPABASE_ACCESS_TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify(body),
});
if (!r.ok) { console.error('Failed:', r.status, (await r.text()).slice(0, 300)); process.exit(1); }
console.log('Email templates updated:', Object.keys(body).filter((k) => k.includes('subjects')).join(', '));
