import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { dateTime } from '@/lib/format';
import type { Referral } from '@/lib/referrals';
import { Badge, Empty } from '@/components/ui';
import { PageHeader, Tabs } from '@/components/admin/kit';
import { ReferralReview } from './ReferralReview';

export const metadata = { title: 'Referred sellers' };

const TABS = [
  { key: 'pending', label: 'To approve', in: ['pending', 'approving'] },
  { key: 'consent', label: 'Waiting for the shop', in: ['awaiting_consent'] },
  { key: 'done', label: 'Decided', in: ['approved', 'rejected', 'declined', 'cancelled', 'expired'] },
];

export default async function ReferredSellers({ searchParams }: { searchParams: { tab?: string } }) {
  const { supabase } = await requireAdmin();
  const tab = TABS.find((t) => t.key === searchParams.tab) ?? TABS[0];
  const [{ data }, ...counts] = await Promise.all([
    supabase
      .from('seller_referrals')
      .select('*, referrer:sellers!seller_referrals_referrer_id_fkey(id, company_name, shop_id)')
      .in('status', tab.in)
      .order('created_at', { ascending: tab.key === 'pending' })
      .limit(100),
    ...TABS.map((t) => supabase.from('seller_referrals').select('id', { count: 'exact', head: true }).in('status', t.in)),
  ]);
  const rows = (data ?? []) as unknown as (Referral & { referrer: { id: string; company_name: string; shop_id: string } | null })[];
  const links = new Map<string, string>();
  await Promise.all(
    rows
      .filter((r) => r.licence_path)
      .map(async (r) => {
        const { data: u } = await supabase.storage.from('licences').createSignedUrl(r.licence_path!, 600);
        if (u) links.set(r.id, u.signedUrl);
      }),
  );
  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Referred sellers"
        icon="store"
        sub="Shops referred by approved sellers. Each one confirmed by email before it appears under To approve."
        actions={
          <Link href="/admin/sellers" className="btn-ghost">
            All sellers
          </Link>
        }
      />
      <Tabs items={TABS.map((t, i) => ({ href: `/admin/sellers/referred?tab=${t.key}`, label: t.label, count: counts[i].count ?? 0, active: t.key === tab.key }))} />
      {rows.length ? (
        <div className="flex flex-col gap-3">
          {rows.map((r) => (
            <div key={r.id} className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5 text-sm shadow-soft">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="text-base font-semibold">{r.company_name}</p>
                <Badge tone={r.status === 'approved' ? 'green' : r.status === 'rejected' ? 'red' : 'gold'}>{r.status.replace(/_/g, ' ')}</Badge>
              </div>
              <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[120px_1fr]">
                {(
                  [
                    ['Referred by', r.referrer ? <Link key="r" href={`/admin/sellers/${r.referrer.id}`}>{`${r.referrer.company_name} · Shop ${r.referrer.shop_id}`}</Link> : '—'],
                    ['Owner', r.owner_name],
                    ['Mobile', r.mobile],
                    ['Email', r.email],
                    ['GSTIN', r.gst_number],
                    ['Address', r.address],
                    ['Licence', `${r.licence_number} · valid until ${r.licence_expiry}`],
                    ['Referred', dateTime(r.created_at)],
                    ['Shop agreed', r.consented_at ? dateTime(r.consented_at) : 'Not yet'],
                  ] as [string, React.ReactNode][]
                ).map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted">{k}</dt>
                    <dd className="break-words font-medium">{v}</dd>
                  </div>
                ))}
              </dl>
              {links.get(r.id) && (
                <a href={links.get(r.id)} target="_blank" rel="noreferrer" className="btn-ghost min-h-[40px] w-fit">
                  📄 View licence copy
                </a>
              )}
              {r.reject_reason && <p className="rounded-lg bg-cream px-3 py-2 text-muted">Reason: {r.reject_reason}</p>}
              {r.seller_id && (
                <Link href={`/admin/sellers/${r.seller_id}`} className="font-medium">
                  Open the seller →
                </Link>
              )}
              {(r.status === 'pending' || r.status === 'approving') && <ReferralReview id={r.id} name={r.company_name} />}
            </div>
          ))}
        </div>
      ) : (
        <Empty title="Nothing here" body="Referrals from sellers appear here." />
      )}
    </div>
  );
}
