import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { dateTime, inr } from '@/lib/format';
import type { Refund } from '@/lib/types';
import { Badge, Empty } from '@/components/ui';
import { PageHeader, Tabs } from '@/components/admin/kit';
import { ActionButton } from '@/components/ActionButton';
import { markRefunded } from '../actions';
import { LiveRefresh } from '@/components/LiveRefresh';
import { cleanSearch, listHref, NoMatches, pageOf, Pager, rangeOf, SearchBox } from '@/components/ListControls';

export const metadata = { title: 'Refunds' };

export default async function Refunds({ searchParams }: { searchParams: { tab?: string; q?: string; page?: string } }) {
  const { supabase } = await requireAdmin();
  const tab = searchParams.tab === 'done' ? 'refunded' : 'pending';
  const q = cleanSearch(searchParams.q);
  const page = pageOf(searchParams.page);
  // Search by order no., customer name, phone or payment ref: find the matching orders first.
  const { data: hits } = q
    ? await supabase.from('orders').select('id').or(`order_no.ilike.%${q}%,ship_name.ilike.%${q}%,ship_phone.ilike.%${q}%,utr.ilike.%${q}%`).limit(500)
    : { data: null };
  let list = supabase
    .from('refunds')
    .select('*, orders(order_no, ship_name, ship_phone, payment_method, utr), sub_orders(shop_id)', { count: 'exact' })
    .eq('status', tab)
    .order('created_at', { ascending: tab === 'pending' });
  if (hits) list = list.in('order_id', hits.length ? hits.map((h) => h.id as string) : ['00000000-0000-0000-0000-000000000000']);
  const [{ data, count: total }, { data: allOwed }] = await Promise.all([
    list.range(...rangeOf(page)),
    supabase.from('refunds').select('amount').eq('status', 'pending'),
  ]);
  const href = (patch: Record<string, string | null>) => listHref('/admin/refunds', { tab: tab === 'refunded' ? 'done' : null, q }, patch);
  const rows = (data ?? []) as (Refund & {
    orders: { order_no: string; ship_name: string; ship_phone: string; payment_method: string; utr: string | null };
    sub_orders: { shop_id: string };
  })[];
  const owed = (allOwed ?? []).reduce((t, r) => t + Number(r.amount), 0);
  const owedCount = (allOwed ?? []).length;

  return (
    <div className="max-w-3xl">
      <LiveRefresh delay={1500} tables={[{ table: 'refunds' }]} />
      <PageHeader
        title="Refunds"
        icon="refund"
        sub="When a shop cancels its part after the customer paid, the amount appears here. Send the money back, then record the reference. The customer is told on WhatsApp."
        summary={tab === 'pending' ? [{ label: 'To refund', value: owedCount, tone: owedCount ? 'bad' : 'neutral' }, { label: 'Amount', value: inr(owed) }] : undefined}
      />
      <Tabs
        items={[
          { href: listHref('/admin/refunds', { q }, {}), label: 'To refund', count: owedCount, active: tab === 'pending' },
          { href: listHref('/admin/refunds', { q }, { tab: 'done' }), label: 'Done', active: tab === 'refunded' },
        ]}
      />
      <div className="mb-4">
        <SearchBox q={q} placeholder="Order no., customer name, phone or payment ref" keep={{ tab: tab === 'refunded' ? 'done' : null }} />
      </div>
      {rows.length ? (
        <div className="flex flex-col gap-3">
          {rows.map((r) => (
            <div key={r.id} className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-line bg-white p-5 text-sm shadow-soft">
              <div className="flex flex-col gap-1">
                <p className="text-base font-semibold">
                  {inr(r.amount)} · <Link href={`/admin/orders/${r.order_id}`}>{r.orders.order_no}</Link>
                </p>
                <p>
                  {r.orders.ship_name} · {r.orders.ship_phone}
                </p>
                <p className="text-muted">
                  Shop {r.sub_orders.shop_id} cancelled: {r.reason ?? 'no reason'} · {dateTime(r.created_at)}
                </p>
                <p className="text-muted">
                  Paid by {r.orders.payment_method === 'bank_transfer' ? 'bank transfer' : 'UPI'} · ref <span className="font-mono">{r.orders.utr ?? '—'}</span>
                </p>
                {r.status === 'refunded' && (
                  <p>
                    <Badge tone="green">Refunded</Badge> ref <span className="font-mono">{r.reference}</span> · {dateTime(r.refunded_at)}
                  </p>
                )}
              </div>
              {r.status === 'pending' && (
                <ActionButton
                  action={markRefunded.bind(null, r.id)}
                  label="Mark refunded"
                  className="btn-green"
                  confirm={`Refund ${inr(r.amount)} to ${r.orders.ship_name}?`}
                  confirmBody={<p>Send the money first, then enter the UTR of your refund. The customer gets it on WhatsApp.</p>}
                  askReason="Refund UTR / reference"
                  done="Refund recorded. The customer was told."
                />
              )}
            </div>
          ))}
        </div>
      ) : q ? (
        <NoMatches filtered clearHref={href({ q: null })} empty="" />
      ) : (
        <Empty title={tab === 'pending' ? 'No refunds owed' : 'No refunds yet'} />
      )}
      <Pager page={page} total={total ?? 0} href={(n) => href({ page: String(n) })} />
    </div>
  );
}
