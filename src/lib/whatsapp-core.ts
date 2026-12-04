import { createHmac, timingSafeEqual } from 'node:crypto';

/** Pure WhatsApp helpers (no database, no network), so they can be unit tested. */

/** wa.me link with the message pre-filled. Without a phone, WhatsApp asks who to send it to. */
export function waLink(phone: string, text: string) {
  return `https://wa.me/${waDigits(phone)}?text=${encodeURIComponent(text)}`;
}

/** Digits with country code, as WhatsApp expects. */
export function waDigits(phone: string) {
  let d = (phone || '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10) d = '91' + d;
  return d;
}

/** Meta refuses template values with line breaks, tabs or runs of spaces, and empty values. */
export function templateParam(v: unknown) {
  return String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 900) || '-';
}

/** Checks Meta's X-Hub-Signature-256 header against the raw request body. */
export function validSignature(raw: string, header: string | null, secret: string | undefined) {
  if (!secret || !header?.startsWith('sha256=')) return false;
  const want = Buffer.from(createHmac('sha256', secret).update(raw, 'utf8').digest('hex'));
  const got = Buffer.from(header.slice(7));
  return want.length === got.length && timingSafeEqual(want, got);
}

export type CheckState = 'ok' | 'warn' | 'bad' | 'info';
export interface HealthCheck {
  key: string;
  label: string;
  state: CheckState;
  detail: string;
}

/** Working (true), broken (false), or null when nothing can be said yet. */
export function overall(checks: HealthCheck[]): boolean | null {
  if (checks.some((c) => c.state === 'bad')) return false;
  return checks.some((c) => c.state === 'ok') ? true : null;
}
