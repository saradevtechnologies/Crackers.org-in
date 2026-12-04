import 'server-only';
import { cache } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

export interface LateRules {
  dispatchDays: number;
  deliveryDays: number;
}

export const getLateRules = cache(async (): Promise<LateRules> => {
  const { data } = await createClient().from('app_settings').select('key, value').in('key', ['late_dispatch_days', 'late_delivery_days']);
  const get = (k: string, d: number) => Number(data?.find((r) => r.key === k)?.value) || d;
  return { dispatchDays: get('late_dispatch_days', 2), deliveryDays: get('late_delivery_days', 10) };
});

const daysAgo = (n: number) => new Date(Date.now() - n * 86400_000).toISOString();

/** Paid parts a shop hasn't dispatched within N days of payment. */
export function lateDispatchQuery(supabase: SupabaseClient, rules: LateRules) {
  return supabase
    .from('sub_orders')
    .select('id, order_id, shop_id, seller_id, subtotal, status, created_at, orders!inner(order_no, confirmed_at, ship_name, ship_city)', { count: 'exact' })
    .in('status', ['confirmed', 'packed'])
    .lt('orders.confirmed_at', daysAgo(rules.dispatchDays));
}

/** Dispatched parts the customer hasn't collected within N days. */
export function lateDeliveryQuery(supabase: SupabaseClient, rules: LateRules) {
  return supabase
    .from('sub_orders')
    .select('id, order_id, shop_id, seller_id, subtotal, status, dispatched_at, lr_number, transport_name, orders!inner(order_no, ship_name, ship_city)', { count: 'exact' })
    .eq('status', 'dispatched')
    .lt('dispatched_at', daysAgo(rules.deliveryDays));
}

/** Everything that needs an admin's attention. Shared by the menu badges and the dashboard. */
export const getAdminCounts = cache(async () => {
  const supabase = createClient();
  const rules = await getLateRules();
  const head = { count: 'exact' as const, head: true };
  const [pay, sellers, bulk, outbox, refunds, lateD, lateL, unpaid, oldestPay, payoutAcc, referrals] = await Promise.all([
    supabase.from('orders').select('id', head).eq('status', 'payment_submitted'),
    supabase.from('sellers').select('id', head).eq('status', 'pending'),
    supabase.from('bulk_applications').select('id', head).in('status', ['pending', 'renewal_pending']).neq('document_paths', '{}'),
    supabase.from('notifications').select('id', head).eq('status', 'queued'),
    supabase.from('refunds').select('id', head).eq('status', 'pending'),
    lateDispatchQuery(supabase, rules).limit(1),
    lateDeliveryQuery(supabase, rules).limit(1),
    supabase.from('orders').select('id', head).eq('status', 'payment_pending').lt('created_at', daysAgo(1)),
    supabase.from('orders').select('payment_submitted_at').eq('status', 'payment_submitted').order('payment_submitted_at').limit(1).maybeSingle(),
    supabase.from('payout_account_requests').select('id', head).eq('status', 'pending'),
    supabase.from('seller_referrals').select('id', head).in('status', ['pending', 'approving']),
  ]);
  return {
    payments: pay.count ?? 0,
    oldestPaymentAt: (oldestPay.data?.payment_submitted_at as string | undefined) ?? null,
    sellers: sellers.count ?? 0,
    referrals: referrals.count ?? 0,
    payoutAccounts: payoutAcc.count ?? 0,
    bulk: bulk.count ?? 0,
    outbox: outbox.count ?? 0,
    refunds: refunds.count ?? 0,
    lateDispatch: lateD.count ?? 0,
    lateDelivery: lateL.count ?? 0,
    unpaidOld: unpaid.count ?? 0,
    rules,
  };
});

/** "3 h", "2 d" — how long something has been waiting. */
export function age(iso: string | null | undefined) {
  if (!iso) return '';
  const h = Math.max(0, (Date.now() - new Date(iso).getTime()) / 3600_000);
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${Math.round(h)} h`;
  return `${Math.round(h / 24)} d`;
}
