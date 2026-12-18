import { redirect } from 'next/navigation';
import { requireSeller } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { dateTime } from '@/lib/format';
import type { ReferralStatus } from '@/lib/referrals';
import { Badge, PageTitle } from '@/components/ui';
import { ActionButton } from '@/components/ActionButton';
import { ReferForm } from './ReferForm';
import { resendReferral, withdrawReferral } from './actions';
import { FilterChips, NoMatches, Pager, SearchBox, cleanSearch, listHref, pageOf, rangeOf } from '@/components/ListControls';

const GROUPS: { key: string; label: string; statuses: ReferralStatus[] }[] = [
  { key: 'waiting', label: 'Waiting', statuses: ['awaiting_consent', 'pending', 'approving'] },
  { key: 'approved', label: 'Approved', statuses: ['approved'] },
  { key: 'closed', label: 'Closed', statuses: ['rejected', 'declined', 'cancelled', 'expired'] },
];

export const metadata = { title: 'Refer a seller' };

const LABEL: Record<ReferralStatus, { text: string; tone: 'gold' | 'green' | 'red' | 'gray' }> = {
  awaiting_consent: { text: 'Waiting for the shop', tone: 'gold' },
  pending: { text: 'Waiting for approval', tone: 'gold' },
  approving: { text: 'Waiting for approval', tone: 'gold' },
  approved: { text: 'Approved', tone: 'green' },
  rejected: { text: 'Rejected', tone: 'red' },
  declined: { text: 'Shop said no', tone: 'gray' },
  cancelled: { text: 'Cancelled', tone: 'gray' },
  expired: { text: 'Link expired', tone: 'gray' },
};

export default async function SellerReferrals({ searchParams }: { searchParams: { q?: string; group?: string; page?: string } }) {
  const { seller } = await requireSeller();
  if (seller.status !== 'approved') redirect('/seller');
  const q = cleanSearch(searchParams.q);
  const group = GROUPS.find((g) => g.key === searchParams.group) ?? null;
  const page = pageOf(searchParams.page);
  // Only the name, date and status: the referrer never sees the new shop's record.
  let query = createAdminClient()
    .from('seller_referrals')
    .select('id, company_name, status, created_at, token_expires_at', { count: 'exact' })
    .eq('referrer_id', seller.id)
    .order('created_at', { ascending: false });
  if (q) query = query.ilike('company_name', `%${q}%`);
  if (group) query = query.in('status', group.statuses);
  const { data, count } = await query.range(...rangeOf(page));
  const total = count ?? 0;
  const cur = { q: q || null, group: group?.key ?? null };
  const href = (patch: Record<string, string | null>) => listHref('/seller/referrals', cur, patch);
  const isFiltered = !!(q || group);
  const now = Date.now();

  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <PageTitle title="Refer a seller" sub="Know another licensed shop? Send us their details. They confirm by email, then our team approves. Up to 5 can wait at once." />
      <ReferForm />
      <section>
        <h2 className="mb-2 text-lg font-semibold">Your referrals</h2>
        <div className="mb-3 flex flex-col gap-3">
          <SearchBox q={q} placeholder="Shop name" keep={{ group: cur.group }} />
          <FilterChips label="Status" items={[{ href: href({ group: null }), label: 'All', active: !group }, ...GROUPS.map((g) => ({ href: href({ group: g.key }), label: g.label, active: group?.key === g.key }))]} />
        </div>
        {data?.length ? (
          <>
          <ul className="flex flex-col gap-2">
            {data.map((r) => {
              const late = r.status === 'awaiting_consent' && r.token_expires_at && Date.parse(r.token_expires_at) < now;
              const l = LABEL[(late ? 'expired' : r.status) as ReferralStatus];
              return (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white p-4 text-sm">
                  <span>
                    <span className="block font-medium">{r.company_name}</span>
                    <span className="text-xs text-muted">{dateTime(r.created_at)}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <Badge tone={l.tone}>{l.text}</Badge>
                    {r.status === 'awaiting_consent' && (
                      <ActionButton action={resendReferral.bind(null, r.id)} label="Resend email" className="btn-ghost min-h-[36px]" done="Email sent" />
                    )}
                    {(r.status === 'awaiting_consent' || r.status === 'pending') && (
                      <ActionButton action={withdrawReferral.bind(null, r.id)} label="Cancel" className="btn-ghost min-h-[36px]" confirm={`Cancel the referral of ${r.company_name}?`} confirmLabel="Cancel referral" done="Cancelled" />
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          <Pager page={page} total={total} href={(n) => href({ page: String(n) })} />
          </>
        ) : isFiltered ? (
          <NoMatches filtered clearHref="/seller/referrals" empty="" />
        ) : (
          <p className="text-sm text-muted">No referrals yet.</p>
        )}
      </section>
    </div>
  );
}
