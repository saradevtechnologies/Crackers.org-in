import { bearerClient } from '@/lib/supabase/bearer';
import { cleanToken, tokenHash } from '@/lib/delivery-core';
import { clientIp, limit, record, usage } from '@/lib/rate-limit';
import { flushWhatsappQueue } from '@/lib/whatsapp';

export const dynamic = 'force-dynamic';

/**
 * Mobile app: POST { "token": "<from the QR>" } with `Authorization: Bearer <Supabase access token>`.
 * Same rules and limits as the /d/<token> page. Returns the same JSON as customer_confirm_by_token:
 * { ok: true, already_delivered, order_no, shop_id, handover_code, ... } or { ok: false, error }.
 */
export async function POST(req: Request) {
  const auth = await bearerClient(req);
  if (!auth) return Response.json({ ok: false, error: 'login' }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { token?: string } | null;
  const raw = String(body?.token ?? '').replace(/^.*\/d\//, ''); // the whole scanned URL is fine too
  const token = cleanToken(raw);
  if (!token) return Response.json({ ok: false, error: 'not_found' }, { status: 400 });

  const failKey = `scanfail:${clientIp()}`;
  const fails = await usage(failKey, 600);
  if (fails.count >= 5) return Response.json({ ok: false, error: 'too_many', retry_after: fails.retryAfter }, { status: 429 });
  const scans = await limit([{ key: `scan:${auth.user.id}`, max: 10, windowSec: 3600 }]);
  if (!scans.ok) return Response.json({ ok: false, error: 'too_many', retry_after: scans.retryAfter }, { status: 429 });

  const { data, error } = await auth.supabase.rpc('customer_confirm_by_token', { p_token_hash: tokenHash(token) });
  if (error) return Response.json({ ok: false, error: 'server' }, { status: 500 });
  const r = data as { ok: boolean; error?: string; already_delivered?: boolean };
  if (!r.ok && r.error === 'not_found') await record(failKey);
  if (r.ok && !r.already_delivered) await flushWhatsappQueue().catch(() => null);
  return Response.json(r, { status: r.ok ? 200 : r.error === 'not_found' ? 404 : 403 });
}
