import 'server-only';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Plain site emails (not logins; Supabase sends those) through ZeptoMail's web API.
 * Uses ZEPTOMAIL_TOKEN, or SMTP_PASS when SMTP is ZeptoMail (it's the same Send Mail token).
 * Returns false when the email could not be sent. Never logs the address.
 */
export async function sendEmail(to: { email: string; name?: string }, subject: string, lines: string[], button?: { label: string; href: string }) {
  const token = (process.env.ZEPTOMAIL_TOKEN || (process.env.SMTP_HOST?.includes('zeptomail') ? process.env.SMTP_PASS : '') || '').replace(/^Zoho-enczapikey\s+/i, '');
  const from = process.env.SMTP_FROM_EMAIL;
  if (!token || !from) {
    console.error('[email] not configured: set ZEPTOMAIL_TOKEN and SMTP_FROM_EMAIL');
    return false;
  }
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1B2640;max-width:560px">${lines.map((l) => `<p>${esc(l)}</p>`).join('')}${
    button ? `<p><a href="${esc(button.href)}" style="background:#8A1C1C;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">${esc(button.label)}</a></p><p style="font-size:13px;color:#666">Or open: ${esc(button.href)}</p>` : ''
  }</div>`;
  try {
    const res = await fetch(process.env.ZEPTOMAIL_API || `https://api.${(process.env.SMTP_HOST || 'smtp.zeptomail.in').replace(/^smtp\./, '')}/v1.1/email`, {
      method: 'POST',
      headers: { Authorization: `Zoho-enczapikey ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
      body: JSON.stringify({
        from: { address: from, name: process.env.SMTP_FROM_NAME || 'Crackers.org.in' },
        to: [{ email_address: { address: to.email, name: to.name } }],
        subject,
        htmlbody: html,
        textbody: [...lines, ...(button ? [`${button.label}: ${button.href}`] : [])].join('\n\n'),
        // The link carries a one-time secret: no click tracking through a third-party address.
        track_clicks: false,
        track_opens: false,
      }),
    });
    if (!res.ok) console.error(`[email] send failed (${res.status})`);
    return res.ok;
  } catch {
    console.error('[email] send failed (no answer)');
    return false;
  }
}
