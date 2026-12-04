import { redirect } from 'next/navigation';
import { requireSeller } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { dateTime } from '@/lib/format';
import type { ReferralStatus } from '@/lib/referrals';
import { Badge, PageTitle } from '@/components/ui';
import { ActionButton } from '@/components/ActionButton';
import { ReferForm } from './ReferForm';
import { resendReferral, withdrawReferral } from './actions';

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

export default async function SellerReferrals() {
  const { seller } = await requireSeller();
  if (seller.status !== 'approved') redirect('/seller');
  // Only the name, date and status: the referrer never sees the new shop's record.
  const { data } = await createAdminClient()
    .from('seller_referrals')
    .select('id, company_name, status, created_at, token_expires_at')
    .eq('referrer_id', seller.id)
    .order('created_at', { ascending: false })
    .limit(100);
  const now = Date.now();

  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <PageTitle title="Refer a seller" sub="Know another licensed shop? Send us their details. They confirm by email, then our team approves. Up to 5 can wait at once." />
      <ReferForm />
      <section>
        <h2 className="mb-2 text-lg font-semibold">Your referrals</h2>
        {data?.length ? (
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
        ) : (
          <p className="text-sm text-muted">No referrals yet.</p>
        )}
      </section>
    </div>
  );
}
