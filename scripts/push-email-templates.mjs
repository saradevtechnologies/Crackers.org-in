#!/usr/bin/env node
/**
 * Installs the branded auth emails (supabase/templates) in your Supabase project, sets the sender to
 * "Crackers.org.in <sales@crackers.org.in>" when SMTP details are given, and adds the redirect URLs.
 *
 *   node --env-file=.env.local scripts/push-email-templates.mjs --dry-run   # show what would change
 *   node --env-file=.env.local scripts/push-email-templates.mjs             # apply
 *
 * Needs SUPABASE_ACCESS_TOKEN: a personal access token from https://supabase.com/dashboard/account/tokens
 * (this is NOT the service role key; keep it out of git and out of Vercel).
 * The project is taken from NEXT_PUBLIC_SUPABASE_URL, or SUPABASE_PROJECT_REF.
 *
 * Optional, to send from your own address (required to drop the "Supabase Auth" sender):
 *   SMTP_HOST, SMTP_PORT (587), SMTP_USER, SMTP_PASS,
 *   SMTP_FROM_EMAIL (default sales@crackers.org.in), SMTP_FROM_NAME (default Crackers.org.in)
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dry = process.argv.includes('--dry-run');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;

function fail(msg) {
  console.error(`\n✖ ${msg}\n`);
  process.exit(1);
}
// Let Node exit on its own once fetch has closed (process.exit right after fetch crashes Node on Windows).
const finish = (code = 0) => {
  process.exitCode = code;
};

const token = env.SUPABASE_ACCESS_TOKEN;
if (!token) fail('Set SUPABASE_ACCESS_TOKEN (personal access token from supabase.com/dashboard/account/tokens).');
const ref = env.SUPABASE_PROJECT_REF || (env.NEXT_PUBLIC_SUPABASE_URL || '').match(/^https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1];
if (!ref) fail('Could not find the project. Set NEXT_PUBLIC_SUPABASE_URL or SUPABASE_PROJECT_REF.');

const api = `https://api.supabase.com/v1/projects/${ref}/config/auth`;
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

// ---- Templates ----
const rawSupport = (env.NEXT_PUBLIC_SUPPORT_PHONE || '').trim();
const support = /^\+?[\d\s-]{10,15}$/.test(rawSupport) ? rawSupport : ''; // skip placeholders like +91XXXXXXXXXX
const subjects = JSON.parse(readFileSync(join(root, 'supabase/templates/subjects.json'), 'utf8'));
// Codes are 6 digits everywhere in the app; Supabase's default for new projects is 8.
const body = { mailer_otp_length: 6 };
for (const [name, subject] of Object.entries(subjects)) {
  let html = readFileSync(join(root, `supabase/templates/${name}.html`), 'utf8');
  html = support
    ? html.replace(/<!--support-->([\s\S]*?)<!--\/support-->/g, (_, s) => s.replace('%SUPPORT_PHONE%', support))
    : html.replace(/<!--support-->[\s\S]*?<!--\/support-->/g, '');
  body[`mailer_subjects_${name}`] = subject;
  body[`mailer_templates_${name}_content`] = html;
}

// ---- Sender (custom SMTP) ----
const fromEmail = env.SMTP_FROM_EMAIL || 'sales@crackers.org.in';
const fromName = env.SMTP_FROM_NAME || 'Crackers.org.in';
if (env.SMTP_HOST) {
  if (!env.SMTP_USER || !env.SMTP_PASS) fail('SMTP_HOST is set: also set SMTP_USER and SMTP_PASS.');
  Object.assign(body, {
    smtp_host: env.SMTP_HOST,
    smtp_port: String(env.SMTP_PORT || 587),
    smtp_user: env.SMTP_USER,
    smtp_pass: env.SMTP_PASS,
    smtp_admin_email: fromEmail,
    smtp_sender_name: fromName,
    smtp_max_frequency: 60,
    // Supabase's built-in mailer allows 2 emails an hour; with your own SMTP this can go up.
    rate_limit_email_sent: Number(env.EMAIL_RATE_LIMIT_PER_HOUR || 100),
  });
}

// ---- Redirect URLs (keep what's there, add ours) ----
const res = await fetch(api, { headers });
if (!res.ok) fail(`Supabase said ${res.status}: ${(await res.text()).slice(0, 300)}`);
const current = await res.json();
const site = (env.NEXT_PUBLIC_SITE_URL || '').replace(/\/$/, '');
const allow = new Set(String(current.uri_allow_list || '').split(',').map((s) => s.trim()).filter(Boolean));
const before = allow.size;
if (site) allow.add(`${site}/**`);
allow.add('http://localhost:3000/**');
if (allow.size !== before) body.uri_allow_list = [...allow].join(',');

// ---- Report ----
console.log(`\nProject ${ref}${dry ? '  (dry run, nothing changed)' : ''}`);
console.log(`  Templates: ${Object.keys(subjects).join(', ')}`);
for (const [name, s] of Object.entries(subjects)) console.log(`    ${name.padEnd(17)} "${s}"`);
console.log(`  Support phone in footer: ${support || '(none: set NEXT_PUBLIC_SUPPORT_PHONE to a real number to show it)'}`);
console.log(`  Code length: 6 digits (now ${current.mailer_otp_length ?? 'default'})`);
if (body.rate_limit_email_sent) console.log(`  Emails per hour: ${body.rate_limit_email_sent} (now ${current.rate_limit_email_sent})`);
console.log(env.SMTP_HOST ? `  Sender: ${fromName} <${fromEmail}> via ${env.SMTP_HOST}:${env.SMTP_PORT || 587} (now ${current.smtp_host ? `${current.smtp_sender_name} <${current.smtp_admin_email}>` : 'Supabase Auth'})` : '  Sender: unchanged. Without SMTP_HOST, Supabase keeps sending as "Supabase Auth" (and only a few emails an hour).');
if (body.uri_allow_list) console.log(`  Redirect URLs: ${body.uri_allow_list}`);
if (current.site_url && site && current.site_url.replace(/\/$/, '') !== site) {
  console.log(`  ⚠ Supabase Site URL is ${current.site_url} but NEXT_PUBLIC_SITE_URL is ${site}. Email buttons use the Supabase Site URL.`);
}
if (dry) {
  finish(0);
} else {
  const put = await fetch(api, { method: 'PATCH', headers, body: JSON.stringify(body) });
  if (!put.ok) {
    console.error(`\n✖ Update failed (${put.status}): ${(await put.text()).slice(0, 400)}\n`);
    finish(1);
  } else {
    console.log('\n✔ Done. Send yourself a "Forgot password" email to check it.\n');
    finish(0);
  }
}
