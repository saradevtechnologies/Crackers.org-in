/**
 * Pure rules for delivery QR tokens (0020). No app imports (only node:crypto), so `npm test` runs it directly.
 *
 * token = base64url(HMAC-SHA256(secret, "<sub_order_id>:<version>"))   43 characters, never stored
 * hash  = base64url(SHA-256(token))                                      what the database stores and looks up
 *
 * The QR holds only `<site>/d/<token>`: no order id, phone or handover code. Reprinting recomputes the same
 * token; an admin "regenerate" bumps the version, so the old QR stops working.
 */
import { createHash, createHmac } from 'node:crypto';

export const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export function deliveryToken(secret: string, subOrderId: string, version: number) {
  if (!secret || secret.length < 32) throw new Error('QR_TOKEN_SECRET must be at least 32 characters.');
  return createHmac('sha256', secret).update(`${subOrderId}:${version}`).digest('base64url');
}

export function tokenHash(token: string) {
  return createHash('sha256').update(token).digest('base64url');
}

/** A token from a URL, or null if it can't be one (checked before any database lookup). */
export function cleanToken(raw: string | null | undefined) {
  const t = String(raw ?? '').trim();
  return TOKEN_RE.test(t) ? t : null;
}
