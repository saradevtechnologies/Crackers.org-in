import { bearerClient } from '@/lib/supabase/bearer';
import { ISSUE_TYPES } from '@/lib/delivery-messages';
import { limit } from '@/lib/rate-limit';
import { errMsg } from '@/lib/format';
import { flushWhatsappQueue } from '@/lib/whatsapp';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Mobile app: report a problem with a delivered parcel, within the problem window.
 * POST { sub_order_id, type, note?, photo? } with `Authorization: Bearer <Supabase access token>`.
 * `photo` is a path the app already uploaded to the private `delivery-issues` bucket, in the user's own folder.
 */
export async function POST(req: Request) {
  const auth = await bearerClient(req);
  if (!auth) return Response.json({ ok: false, error: 'login' }, { status: 401 });
  const b = (await req.json().catch(() => null)) as { sub_order_id?: string; type?: string; note?: string; photo?: string } | null;
  const subId = String(b?.sub_order_id ?? '');
  const type = String(b?.type ?? '');
  const photo = b?.photo ? String(b.photo) : null;
  if (!UUID.test(subId)) return Response.json({ ok: false, error: 'Order not found' }, { status: 400 });
  if (!(type in ISSUE_TYPES) || type === 'reported_by_reply') return Response.json({ ok: false, error: 'Choose what went wrong' }, { status: 400 });
  if (photo && (!photo.startsWith(`${auth.user.id}/`) || photo.includes('..'))) {
    return Response.json({ ok: false, error: 'Photo upload failed. Try again.' }, { status: 400 });
  }
  const rl = await limit([{ key: `issue:${auth.user.id}`, max: 10, windowSec: 3600 }]);
  if (!rl.ok) return Response.json({ ok: false, error: 'too_many', retry_after: rl.retryAfter }, { status: 429 });

  const { error } = await auth.supabase.rpc('customer_report_issue', {
    p_sub_id: subId,
    p_type: type,
    p_note: String(b?.note ?? '').trim().slice(0, 1000) || null,
    p_photo_url: photo,
  });
  if (error) return Response.json({ ok: false, error: errMsg(error) }, { status: 400 });
  await flushWhatsappQueue().catch(() => null);
  return Response.json({ ok: true });
}
