import { limit, clientIp } from '@/lib/rate-limit';
import { referralByToken } from '@/lib/referrals';
import { Card, PageTitle } from '@/components/ui';
import { ConsentForm } from './ConsentForm';

// The address holds a one-time secret: keep it out of search engines and referrer headers.
export const metadata = { title: 'Confirm your shop', robots: { index: false }, referrer: 'no-referrer' as const };

export default async function ReferralConsent({ params }: { params: { token: string } }) {
  const rl = await limit([{ key: `ref_view:${clientIp()}`, max: 60, windowSec: 3600 }]);
  const r = rl.ok ? await referralByToken(params.token) : null;
  if (!r)
    return (
      <div className="mx-auto max-w-md text-center">
        <PageTitle title="This link is not working" sub="It has expired, was already used, or was replaced by a newer email. Ask the shop that referred you to send it again." />
      </div>
    );
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <PageTitle title="Sell on crackers.org.in?" sub={`${r.referrer} referred your shop. Check the details, then choose.`} />
      <Card>
        <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[130px_1fr]">
          {(
            [
              ['Shop', r.company_name],
              ['Owner', r.owner_name],
              ['Mobile', r.mobile],
              ['Email', r.email],
              ['GSTIN', r.gst_number],
              ['Address', r.address],
              ['Licence', `${r.licence_number} · valid until ${r.licence_expiry}`],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted">{k}</dt>
              <dd className="break-words font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <ConsentForm token={params.token} />
    </div>
  );
}
