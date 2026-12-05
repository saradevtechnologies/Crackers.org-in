import Link from 'next/link';
import { requireOwner } from '@/lib/auth';
import { dateTime, inr } from '@/lib/format';
import type { Payout, Seller } from '@/lib/types';
import { Badge, Card, Empty } from '@/components/ui';
import { PageHeader, Tabs } from '@/components/admin/kit';
import { ActionButton } from '@/components/ActionButton';
import { createPayouts, deletePayout, markPayoutPaid } from '../actions';
import { LiveRefresh } from '@/components/LiveRefresh';
import { cleanSearch, listHref, NoMatches, pageOf, Pager, rangeOf, SearchBox } from '@/components/ListControls';

export const metadata = { title: 'Seller payouts' };

type Owed = { seller_id: string; shop_id: string; gross: number; commission: number; net: number };

export default async function Payouts({ searchParams }: { searchParams: { tab?: string; q?: string; page?: string } }) {
  const { supabase } = await requireOwner();
  const history = searchParams.tab === 'paid';
  const q = cleanSearch(searchParams.q);
  const page = pageOf(searchParams.page);
  const [{ data: owedRows }, { data: sellers }, { data: pendingRows }] = await Promise.all([
    supabase.from('payable_sub_orders').select('seller_id, shop_id, gross, commission, net'),
    supabase.from('sellers').select('id, shop_id, company_name, contact_phone, upi_id, payout_account_name, payout_account_number, payout_ifsc'),
    supabase.from('payouts').select('net').eq('status', 'pending'),
  ]);
  const sellerOf = new Map(((sellers ?? []) as Seller[]).map((s) => [s.id, s]));
  // Search: payout no., transfer UTR, or the shop's ID / name.
  let pq = supabase
    .from('payouts')
    .select('*', { count: 'exact' })
    .eq('status', history ? 'paid' : 'pending')
    .order(history ? 'paid_at' : 'created_at', { ascending: !history });
  if (q) {
    const needle = q.toLowerCase();
    const shops = ((sellers ?? []) as Seller[]).filter((s) => s.shop_id.toLowerCase().includes(needle) || s.company_name.toLowerCase().includes(needle)).map((s) => s.id);
    pq = pq.or([`payout_no.ilike.%${q}%`, `utr.ilike.%${q}%`, ...(shops.length ? [`seller_id.in.(${shops.slice(0, 200).join(',')})`] : [])].join(','));
  }
  const { data: payouts, count: total } = await pq.range(...rangeOf(page));
  const href = (patch: Record<string, string | null>) => listHref('/admin/payouts', { tab: history ? 'paid' : null, q }, patch);

  const owed = new Map<string, Owed & { count: number }>();
  ((owedRows ?? []) as Owed[]).forEach((r) => {
    const o = owed.get(r.seller_id) ?? { seller_id: r.seller_id, shop_id: r.shop_id, gross: 0, commission: 0, net: 0, count: 0 };
    o.gross += Number(r.gross);
    o.commission += Number(r.commission);
    o.net += Number(r.net);
    o.count += 1;
    owed.set(r.seller_id, o);
  });
  const owedList = Array.from(owed.values()).sort((a, b) => b.net - a.net);
  const owedNet = owedList.reduce((t, o) => t + o.net, 0);
  const list = (payouts ?? []) as Payout[];
  const pendingCount = (pendingRows ?? []).length;
  const pendingNet = (pendingRows ?? []).reduce((t, p) => t + Number(p.net), 0);

  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <LiveRefresh delay={1500} tables={[{ table: 'payouts' }, { table: 'sub_orders' }]} />
      <PageHeader
        title="Seller payouts"
        icon="money"
        sub="Once a week: create payouts for delivered orders, transfer the money to each shop, then mark each payout paid with your UTR. Shops are told on WhatsApp."
        summary={[
          { label: 'Owed now', value: inr(owedNet), tone: owedNet ? 'warn' : 'neutral' },
          { label: 'Shops owed', value: owedList.length },
          { label: history ? 'Paid (shown)' : 'Waiting to transfer', value: inr(pendingNet), tone: !history && pendingNet ? 'brand' : 'neutral' },
        ]}
      />
      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-muted">Owed now (delivered orders not in a payout yet)</p>
            <p className="text-2xl font-semibold">{inr(owedNet)}</p>
          </div>
          {owedList.length > 0 && (
            <ActionButton
              action={createPayouts}
              label="Create this week's payouts"
              className="btn-primary"
              confirm={`Create payouts for ${owedList.length} shop(s), ${inr(owedNet)} in total?`}
              done="Payouts created. Transfer the money, then mark each one paid."
            />
          )}
        </div>
        {owedList.length ? (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Shop</th>
                  <th>Orders</th>
                  <th>Sales</th>
                  <th>Commission</th>
                  <th>To pay</th>
                </tr>
              </thead>
              <tbody>
                {owedList.map((o) => (
                  <tr key={o.seller_id}>
                    <td>
                      <Link href={`/admin/sellers/${o.seller_id}`}>Shop {o.shop_id}</Link>
                      <span className="block text-xs text-muted">{sellerOf.get(o.seller_id)?.company_name}</span>
                    </td>
                    <td>{o.count}</td>
                    <td>{inr(o.gross)}</td>
                    <td>{inr(o.commission)}</td>
                    <td className="font-semibold">{inr(o.net)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted">Nothing owed right now. A shop's order is added here once it is delivered to the customer.</p>
        )}
      </Card>

      <Tabs
        items={[
          { href: listHref('/admin/payouts', { q }, {}), label: 'To transfer', count: pendingCount, active: !history },
          { href: listHref('/admin/payouts', { q }, { tab: 'paid' }), label: 'Paid', active: history },
        ]}
      />
      <SearchBox q={q} placeholder="Payout no., UTR, shop ID or shop name" keep={{ tab: history ? 'paid' : null }} />

      {!history && !q && pendingCount > 0 && <p className="font-semibold">Total to transfer: {inr(pendingNet)}</p>}
      {list.length ? (
        <div className="flex flex-col gap-3">
          {list.map((p) => {
            const s = sellerOf.get(p.seller_id);
            return (
              <div key={p.id} className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-line bg-white p-4 text-sm">
                <div className="flex flex-col gap-1">
                  <p className="text-base font-semibold">
                    {inr(p.net)} → Shop {s?.shop_id} <span className="font-normal text-muted">· {s?.company_name}</span>
                  </p>
                  <p className="text-muted">
                    {p.payout_no} · sales {inr(p.gross)} − commission {inr(p.commission)} · created {dateTime(p.created_at)}
                  </p>
                  <p>
                    {s?.payout_account_number ? (
                      <>
                        Bank: {s.payout_account_name} · <span className="font-mono">{s.payout_account_number}</span> · <span className="font-mono">{s.payout_ifsc}</span>
                      </>
                    ) : s?.upi_id ? (
                      <>
                        UPI: <span className="font-mono">{s.upi_id}</span>
                      </>
                    ) : (
                      <span className="text-maroon">No payout account yet. Call the shop: {s?.contact_phone}</span>
                    )}
                  </p>
                  {p.status === 'paid' && (
                    <p>
                      <Badge tone="green">Paid</Badge> UTR <span className="font-mono">{p.utr}</span> · {dateTime(p.paid_at)}
                    </p>
                  )}
                </div>
                {p.status === 'pending' && (
                  <div className="flex flex-wrap gap-2">
                    <ActionButton action={deletePayout.bind(null, p.id)} label="Undo" className="btn-ghost" confirm="Remove this payout?" confirmBody={<p>Its orders go back to &lsquo;owed&rsquo; and appear in next week&apos;s payout.</p>} done="Payout removed" />
                    <ActionButton
                      action={markPayoutPaid.bind(null, p.id)}
                      label={`Mark ${inr(p.net)} paid`}
                      className="btn-green"
                      confirm={`Paid ${inr(p.net)} to Shop ${s?.shop_id}?`}
                      confirmBody={<p>Enter the UTR of your bank transfer. The shop gets it on WhatsApp.</p>}
                      askReason="UTR of your transfer"
                      done="Payout marked paid. The shop was told."
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : q ? (
        <NoMatches filtered clearHref={href({ q: null })} empty="" />
      ) : (
        <Empty title={history ? 'No paid payouts yet' : 'No payouts waiting'} body={history ? undefined : 'Create this week\'s payouts above.'} />
      )}
      <Pager page={page} total={total ?? 0} href={(n) => href({ page: String(n) })} />
    </div>
  );
}
