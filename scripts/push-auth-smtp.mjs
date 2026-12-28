// Usage: npm run auth:smtp            (needs SUPABASE_URL, SUPABASE_ACCESS_TOKEN, RESEND_API_KEY in backend/.env)
//        npm run auth:smtp -- --off   (back to Supabase's built-in mailer)
// Sets Resend as the SMTP server for Supabase Auth emails. Only the smtp_* fields are changed.
// Optional in .env: SMTP_FROM (default onboarding@resend.dev, the Resend test sender that can only
// deliver to your own Resend account email until you verify a domain), SMTP_SENDER_NAME.
const { SUPABASE_URL, SUPABASE_ACCESS_TOKEN, RESEND_API_KEY, SMTP_FROM, SMTP_SENDER_NAME } = process.env;
if (!SUPABASE_URL || !SUPABASE_ACCESS_TOKEN) { console.error('SUPABASE_URL and SUPABASE_ACCESS_TOKEN are required in .env'); process.exit(1); }
const off = process.argv.includes('--off');
if (!off && !RESEND_API_KEY) { console.error('RESEND_API_KEY is required in .env'); process.exit(1); }
const ref = new URL(SUPABASE_URL).hostname.split('.')[0];
const body = off
  ? { smtp_host: null, smtp_port: null, smtp_user: null, smtp_pass: null, smtp_admin_email: null, smtp_sender_name: null }
  : { smtp_host: 'smtp.resend.com', smtp_port: '465', smtp_user: 'resend', smtp_pass: RESEND_API_KEY,
      smtp_admin_email: SMTP_FROM || 'onboarding@resend.dev', smtp_sender_name: SMTP_SENDER_NAME || 'همراه دانشجو' };
const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
  method: 'PATCH', headers: { Authorization: `Bearer ${SUPABASE_ACCESS_TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify(body),
});
if (!r.ok) { console.error('Failed:', r.status, (await r.text()).slice(0, 300)); process.exit(1); }
console.log(off ? 'Custom SMTP turned off (built-in mailer).' : `Resend SMTP set. Sender: ${body.smtp_admin_email}`);
