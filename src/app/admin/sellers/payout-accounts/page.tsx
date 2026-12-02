import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { dateTime } from '@/lib/format';
import { age } from '@/lib/admin-data';
import { Empty } from '@/components/ui';
import { PageHeader } from '@/components/admin/kit';
import type { PayoutAccountRequest, Seller } from '@/lib/types';
import { PayoutRequestActions } from '../PayoutRequestActions';
import { accountText } from '@/lib/payout-account';

export const metadata = { title: 'Payout accounts to verify' };

export default async function PayoutAccounts() {
  const { supabase, isOwner } = await requireAdmin();
  const { data } = await supabase
    .from('payout_account_requests')
    .select('*, sellers(id, shop_id, company_name, contact_phone, payout_account_name, payout_account_number, payout_ifsc, upi_id)')
    .eq('status', 'pending')
    .order('created_at');
  const rows = (data ?? []) as (PayoutAccountRequest & {
    sellers: Pick<Seller, 'id' | 'shop_id' | 'company_name' | 'contact_phone' | 'payout_account_name' | 'payout_account_number' | 'payout_ifsc' | 'upi_id'>;
  })[];

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <PageHeader
        icon="shield"
        title="Payout accounts to verify"
        sub="A shop asked to change where its payouts go. Call the shop on its registered number before approving: a stolen login could try to divert money."
        actions={<Link href="/admin/sellers" className="btn-ghost">Back to sellers</Link>}
      />
      {rows.length ? (
        rows.map((r) => {
          const s = r.sellers;
          const next = accountText(r.account_name, r.account_number, r.ifsc, r.upi_id);
          return (
            <div key={r.id} className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5 text-sm shadow-soft">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <Link href={`/admin/sellers/${s.id}`} className="text-base font-semibold">{s.company_name}</Link>
                  <p className="text-muted">Shop {s.shop_id} · requested {dateTime(r.created_at)} ({age(r.created_at)} ago)</p>
                </div>
                <a href={`tel:${s.contact_phone}`} className="btn-ghost min-h-[40px]">📞 Call {s.contact_phone}</a>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-xl bg-cream/60 p-3">
                  <p className="text-xs uppercase tracking-wide text-muted">Now</p>
                  <p className="num">{accountText(s.payout_account_name, s.payout_account_number, s.payout_ifsc, s.upi_id)}</p>
                </div>
                <div className="rounded-xl border border-gold/50 bg-gold-light p-3 text-gold-text">
                  <p className="text-xs uppercase tracking-wide">Requested</p>
                  <p className="num font-medium">{next}</p>
                </div>
              </div>
              <PayoutRequestActions id={r.id} shop={s.company_name} phone={s.contact_phone} account={next} isOwner={isOwner} />
            </div>
          );
        })
      ) : (
        <Empty title="Nothing to verify" body="Payout account changes from shops appear here." />
      )}
    </div>
  );
}
