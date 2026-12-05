import { createAdminClient } from '@/lib/supabase/admin';
import { flushWhatsappQueue } from '@/lib/whatsapp';
import { runWhatsappHealth } from '@/lib/whatsapp-health';
import { inr } from '@/lib/format';

/**
 * Morning WhatsApp summary for every owner (with a mobile on their profile).
 * Also runs the parcel-receipt job first (0017): reminders to customers, then automatic confirmation.
 * Called by Vercel Cron (vercel.json, 8:00 IST) with `Authorization: Bearer $CRON_SECRET`.
 * Any other scheduler works too: GET this URL with the same header.
 */
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return new Response('Unauthorized', { status: 401 });

  const db = createAdminClient();
  const { data: receipts, error: receiptError } = await db.rpc('process_receipt_reminders');
  const receipt = (receipts ?? { reminded: 0, auto: 0 }) as { reminded: number; auto: number };
  // Yesterday in India
  const istMidnight = new Date(Date.now() + 5.5 * 3600_000);
  istMidnight.setUTCHours(0, 0, 0, 0);
  const end = new Date(istMidnight.getTime() - 5.5 * 3600_000);
  const start = new Date(end.getTime() - 86400_000);
  const dayLabel = start.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });

  const { data: rules } = await db.from('app_settings').select('key, value').in('key', ['late_dispatch_days', 'late_delivery_days']);
  const rule = (k: string, d: number) => Number(rules?.find((r) => r.key === k)?.value) || d;
  const lateDispatchBefore = new Date(Date.now() - rule('late_dispatch_days', 2) * 86400_000).toISOString();
  const lateDeliveryBefore = new Date(Date.now() - rule('late_delivery_days', 10) * 86400_000).toISOString();
  const head = { count: 'exact' as const, head: true };

  const [placed, confirmed, pending, lateD, lateL, refunds, sellers, bulk, owners, notReceived] = await Promise.all([
    db.from('orders').select('total').gte('created_at', start.toISOString()).lt('created_at', end.toISOString()),
    db.from('orders').select('total').gte('confirmed_at', start.toISOString()).lt('confirmed_at', end.toISOString()),
    db.from('orders').select('id', head).eq('status', 'payment_submitted'),
    db.from('sub_orders').select('shop_id, orders!inner(confirmed_at)').in('status', ['confirmed', 'packed']).lt('orders.confirmed_at', lateDispatchBefore),
    db.from('sub_orders').select('id', head).eq('status', 'dispatched').lt('dispatched_at', lateDeliveryBefore),
    db.from('refunds').select('amount').eq('status', 'pending'),
    db.from('sellers').select('id', head).eq('status', 'pending'),
    db.from('bulk_applications').select('id', head).in('status', ['pending', 'renewal_pending']).neq('document_paths', '{}'),
    db.from('profiles').select('full_name, phone').eq('role', 'admin').eq('admin_level', 'owner').not('phone', 'is', null),
    db.from('sub_orders').select('id', head).eq('status', 'dispatched').not('receipt_issue_at', 'is', null),
  ]);

  const sum = (rows: { total?: number; amount?: number }[] | null) => (rows ?? []).reduce((t, r) => t + Number(r.total ?? r.amount ?? 0), 0);
  const lateShops = Array.from(new Set((lateD.data ?? []).map((r) => r.shop_id))).slice(0, 5);

  const text = [
    `here is your summary for ${dayLabel}.`,
    `Orders placed: ${placed.data?.length ?? 0} (${inr(sum(placed.data))}).`,
    `Payments confirmed: ${confirmed.data?.length ?? 0} (${inr(sum(confirmed.data))}).`,
    `Waiting now: ${pending.count ?? 0} payments to verify, ${sellers.count ?? 0} sellers and ${bulk.count ?? 0} bulk buyers to approve.`,
    `Late: ${lateD.data?.length ?? 0} not dispatched${lateShops.length ? ` (shops ${lateShops.join(', ')})` : ''}, ${lateL.count ?? 0} not collected.`,
    `Parcels: ${notReceived.count ?? 0} customers say not received${receiptError ? ' (receipt reminders failed today)' : `, ${receipt.reminded} reminded to confirm, ${receipt.auto} marked received automatically`}.`,
    refunds.data?.length ? `Refunds owed: ${refunds.data.length} (${inr(sum(refunds.data))}).` : 'No refunds owed.',
  ].join(' ');

  for (const o of owners.data ?? []) {
    await db.rpc('queue_message', { p_phone: o.phone, p_name: o.full_name ?? 'Owner', p_text: text });
  }
  await flushWhatsappQueue();
  await runWhatsappHealth().catch(() => null);
  return Response.json({ ok: true, sentTo: owners.data?.length ?? 0, receipts: receiptError ? { error: receiptError.message } : receipt });
}
