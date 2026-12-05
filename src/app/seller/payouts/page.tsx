import Link from 'next/link';
import { requireSeller } from '@/lib/auth';
import { dateTime, inr } from '@/lib/format';
import type { Payout } from '@/lib/types';
import { Badge, Card, Empty, PageTitle } from '@/components/ui';
import { FilterChips, NoMatches, Pager, SearchBox, cleanSearch, listHref, pageOf, rangeOf } from '@/components/ListControls';

export const metadata = { title: 'Payouts' };

export default async function SellerPayouts({ searchParams }: { searchParams: { q?: string; status?: string; page?: string } }) {
  const { supabase, seller } = await requireSeller();
  const q = cleanSearch(searchParams.q);
  const status = searchParams.status === 'paid' || searchParams.status === 'pending' ? searchParams.status : null;
  const page = pageOf(searchParams.page);
  let list = supabase.from('payouts').select('*', { count: 'exact' }).eq('seller_id', seller.id).order('created_at', { ascending: false });
  if (q) list = list.or(`payout_no.ilike.%${q}%,utr.ilike.%${q}%`);
  if (status === 'paid') list = list.eq('status', 'paid');
  if (status === 'pending') list = list.neq('status', 'paid');
  const [{ data: owed }, { data: payouts, count }] = await Promise.all([
    supabase.from('payable_sub_orders').select('gross, commission, net').eq('seller_id', seller.id),
    list.range(...rangeOf(page)),
  ]);
  const total = count ?? 0;
  const cur = { q: q || null, status };
  const href = (patch: Record<string, string | null>) => listHref('/seller/payouts', cur, patch);
  const isFiltered = !!(q || status);
  const next = (owed ?? []).reduce(
    (t, r) => ({ gross: t.gross + Number(r.gross), commission: t.commission + Number(r.commission), net: t.net + Number(r.net) }),
    { gross: 0, commission: 0, net: 0 },
  );
  const noAccount = !seller.payout_account_number && !seller.upi_id;

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <PageTitle title="Payouts" sub="We pay your sales, minus commission, once a week. An order counts once the customer confirms they received it." />
      {noAccount && (
        <p className="rounded-xl bg-gold-light px-3 py-2 text-sm text-gold-text">
          Add your bank account or UPI ID in <Link href="/seller/settings">Shop settings</Link> so we can pay you.
        </p>
      )}
      <Card className="grid grid-cols-3 gap-3 text-sm">
        <div>
          <p className="text-muted">Next payout: sales</p>
          <p className="text-lg font-semibold">{inr(next.gross)}</p>
        </div>
        <div>
          <p className="text-muted">Commission</p>
          <p className="text-lg font-semibold">−{inr(next.commission)}</p>
        </div>
        <div>
          <p className="text-muted">You get</p>
          <p className="text-lg font-semibold text-leaf-dark">{inr(next.net)}</p>
        </div>
      </Card>
      <div className="flex flex-col gap-3">
        <SearchBox q={q} placeholder="Payout number or UTR" keep={{ status }} />
        <FilterChips
          label="Status"
          items={[
            { href: href({ status: null }), label: 'All', active: !status },
            { href: href({ status: 'pending' }), label: 'Being paid', active: status === 'pending' },
            { href: href({ status: 'paid' }), label: 'Paid', active: status === 'paid' },
          ]}
        />
      </div>
      {(payouts as Payout[] | null)?.length ? (
        <>
        <div className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-white">
          {(payouts as Payout[]).map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
              <div>
                <p className="font-semibold">{inr(p.net)}</p>
                <p className="text-muted">
                  {p.payout_no} · sales {inr(p.gross)} − commission {inr(p.commission)}
                </p>
              </div>
              <div className="text-right">
                <Badge tone={p.status === 'paid' ? 'green' : 'gold'}>{p.status === 'paid' ? 'Paid' : 'Being paid'}</Badge>
                <p className="text-xs text-muted">
                  {p.status === 'paid' ? `UTR ${p.utr} · ${dateTime(p.paid_at)}` : `Created ${dateTime(p.created_at)}`}
                </p>
              </div>
            </div>
          ))}
        </div>
        <Pager page={page} total={total} href={(n) => href({ page: String(n) })} />
        </>
      ) : isFiltered ? (
        <NoMatches filtered clearHref="/seller/payouts" empty="" />
      ) : (
        <Empty title="No payouts yet" body="Your first payout appears here after your orders are delivered." />
      )}
    </div>
  );
}
