import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { dateTime } from '@/lib/format';
import type { Referral } from '@/lib/referrals';
import { Badge, Empty } from '@/components/ui';
import { PageHeader, Tabs } from '@/components/admin/kit';
import { ReferralReview } from './ReferralReview';
import { cleanSearch, listHref, NoMatches, pageOf, Pager, rangeOf, SearchBox } from '@/components/ListControls';

export const metadata = { title: 'Referred sellers' };

const TABS = [
  { key: 'pending', label: 'To approve', in: ['pending', 'approving'] },
  { key: 'consent', label: 'Waiting for the shop', in: ['awaiting_consent'] },
  { key: 'done', label: 'Decided', in: ['approved', 'rejected', 'declined', 'cancelled', 'expired'] },
];

export default async function ReferredSellers({ searchParams }: { searchParams: { tab?: string; q?: string; page?: string } }) {
  const { supabase } = await requireAdmin();
  const tab = TABS.find((t) => t.key === searchParams.tab) ?? TABS[0];
  const q = cleanSearch(searchParams.q);
  const page = pageOf(searchParams.page);
  let list = supabase
    .from('seller_referrals')
    .select('*, referrer:sellers!seller_referrals_referrer_id_fkey(id, company_name, shop_id)', { count: 'exact' })
    .in('status', tab.in)
    .order('created_at', { ascending: tab.key === 'pending' });
  if (q) list = list.or(`company_name.ilike.%${q}%,owner_name.ilike.%${q}%,mobile.ilike.%${q}%,email.ilike.%${q}%,gst_number.ilike.%${q}%,licence_number.ilike.%${q}%,address.ilike.%${q}%`);
  const href = (patch: Record<string, string | null>) => listHref('/admin/sellers/referred', { tab: tab.key, q }, patch);
  const [{ data, count: total }, ...counts] = await Promise.all([
    list.range(...rangeOf(page)),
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
      <Tabs items={TABS.map((t, i) => ({ href: listHref('/admin/sellers/referred', { q }, { tab: t.key }), label: t.label, count: counts[i].count ?? 0, active: t.key === tab.key }))} />
      <div className="mb-4">
        <SearchBox q={q} placeholder="Shop, owner, mobile, email, GSTIN, licence no. or town" keep={{ tab: tab.key }} />
      </div>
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
      ) : q ? (
        <NoMatches filtered clearHref={href({ q: null })} empty="" />
      ) : (
        <Empty title="Nothing here" body="Referrals from sellers appear here." />
      )}
      <Pager page={page} total={total ?? 0} href={(n) => href({ page: String(n) })} />
    </div>
  );
}
