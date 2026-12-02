import Link from 'next/link';
import { requireSeller } from '@/lib/auth';
import { dateTime, inr } from '@/lib/format';
import type { Payout } from '@/lib/types';
import { Badge, Card, Empty, PageTitle } from '@/components/ui';

export const metadata = { title: 'Payouts' };

export default async function SellerPayouts() {
  const { supabase, seller } = await requireSeller();
  const [{ data: owed }, { data: payouts }] = await Promise.all([
    supabase.from('payable_sub_orders').select('gross, commission, net').eq('seller_id', seller.id),
    supabase.from('payouts').select('*').eq('seller_id', seller.id).order('created_at', { ascending: false }).limit(50),
  ]);
  const next = (owed ?? []).reduce(
    (t, r) => ({ gross: t.gross + Number(r.gross), commission: t.commission + Number(r.commission), net: t.net + Number(r.net) }),
    { gross: 0, commission: 0, net: 0 },
  );
  const noAccount = !seller.payout_account_number && !seller.upi_id;

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <PageTitle title="Payouts" sub="We pay your sales, minus commission, once a week. An order counts once it is delivered (customer OTP entered)." />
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
      {(payouts as Payout[] | null)?.length ? (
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
      ) : (
        <Empty title="No payouts yet" body="Your first payout appears here after your orders are delivered." />
      )}
    </div>
  );
}
