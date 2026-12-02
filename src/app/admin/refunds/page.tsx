import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { dateTime, inr } from '@/lib/format';
import type { Refund } from '@/lib/types';
import { Badge, Empty } from '@/components/ui';
import { PageHeader, Tabs } from '@/components/admin/kit';
import { ActionButton } from '@/components/ActionButton';
import { markRefunded } from '../actions';

export const metadata = { title: 'Refunds' };

export default async function Refunds({ searchParams }: { searchParams: { tab?: string } }) {
  const { supabase } = await requireAdmin();
  const tab = searchParams.tab === 'done' ? 'refunded' : 'pending';
  const { data } = await supabase
    .from('refunds')
    .select('*, orders(order_no, ship_name, ship_phone, payment_method, utr), sub_orders(shop_id)')
    .eq('status', tab)
    .order('created_at', { ascending: tab === 'pending' })
    .limit(200);
  const rows = (data ?? []) as (Refund & {
    orders: { order_no: string; ship_name: string; ship_phone: string; payment_method: string; utr: string | null };
    sub_orders: { shop_id: string };
  })[];
  const owed = rows.reduce((t, r) => t + Number(r.amount), 0);

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Refunds"
        icon="refund"
        sub="When a shop cancels its part after the customer paid, the amount appears here. Send the money back, then record the reference. The customer is told on WhatsApp."
        summary={tab === 'pending' ? [{ label: 'To refund', value: rows.length, tone: rows.length ? 'bad' : 'neutral' }, { label: 'Amount', value: inr(owed) }] : undefined}
      />
      <Tabs
        items={[
          { href: '/admin/refunds', label: 'To refund', active: tab === 'pending' },
          { href: '/admin/refunds?tab=done', label: 'Done', active: tab === 'refunded' },
        ]}
      />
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
      ) : (
        <Empty title={tab === 'pending' ? 'No refunds owed' : 'No refunds yet'} />
      )}
    </div>
  );
}
