import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import type { Seller, SellerStatus } from '@/lib/types';
import { Badge, Empty } from '@/components/ui';
import { PageHeader, Tabs } from '@/components/admin/kit';
import { SellerReview } from './SellerReview';
import { LiveRefresh } from '@/components/LiveRefresh';
import { cleanSearch, listHref, NoMatches, pageOf, Pager, rangeOf, SearchBox } from '@/components/ListControls';

const TABS: { key: SellerStatus; label: string }[] = [
  { key: 'pending', label: 'Waiting for approval' },
  { key: 'approved', label: 'Approved' },
  { key: 'suspended', label: 'Suspended' },
  { key: 'rejected', label: 'Rejected' },
];

export const metadata = { title: 'Sellers' };

export default async function AdminSellers({ searchParams }: { searchParams: { tab?: string; deleted?: string; q?: string; page?: string } }) {
  const { supabase } = await requireAdmin();
  const tab = TABS.find((t) => t.key === searchParams.tab)?.key ?? 'pending';
  const q = cleanSearch(searchParams.q);
  const page = pageOf(searchParams.page);
  let list = supabase.from('sellers').select('*', { count: 'exact' }).eq('status', tab).order('created_at', { ascending: tab === 'pending' });
  if (q) list = list.or(`company_name.ilike.%${q}%,shop_id.ilike.%${q}%,gst_number.ilike.%${q}%,licence_number.ilike.%${q}%,address.ilike.%${q}%,contact_phone.ilike.%${q}%,email.ilike.%${q}%`);
  const href = (patch: Record<string, string | null>) => listHref('/admin/sellers', { tab, q }, patch);
  const [{ count: payoutReqs }, { count: referred }, { data, count: total }, ...counts] = await Promise.all([
    supabase.from('payout_account_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    supabase.from('seller_referrals').select('id', { count: 'exact', head: true }).in('status', ['pending', 'approving']),
    list.range(...rangeOf(page)),
    ...TABS.map((t) => supabase.from('sellers').select('id', { count: 'exact', head: true }).eq('status', t.key)),
  ]);
  const sellers = (data ?? []) as Seller[];
  // Self-registered shops that haven't clicked their verification email yet (0015). Can't be approved until they do.
  const { data: unverifiedIds } = await supabase.rpc('admin_unverified_seller_ids');
  const unverified = new Set(((unverifiedIds ?? []) as string[]).map(String));
  const links = new Map<string, string>();
  await Promise.all(
    sellers
      .filter((s) => s.licence_path)
      .map(async (s) => {
        const { data: u } = await supabase.storage.from('licences').createSignedUrl(s.licence_path!, 600);
        if (u) links.set(s.id, u.signedUrl);
      }),
  );
  const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);

  return (
    <div className="max-w-4xl">
      <LiveRefresh delay={1500} tables={[{ table: 'sellers' }]} />
      <PageHeader
        title="Sellers"
        icon="store"
        sub="Check the licence copy, licence number, expiry and GST before approving. The seller is told on WhatsApp either way."
        actions={
          <>
            <Link href="/admin/sellers/share" className="btn-ghost">
              Sign-up link &amp; QR
            </Link>
            <Link href="/admin/sellers/referred" className="btn-ghost">
              Referred{referred ? ` (${referred})` : ''}
            </Link>
            <Link href="/admin/sellers/new" className="btn-primary">
              + Add seller
            </Link>
          </>
        }
      />
      {searchParams.deleted && (
        <p className="mb-4 rounded-xl bg-leaf-light px-4 py-3 text-sm text-leaf-dark">
          ✓ Shop {searchParams.deleted.replace(/[^\w-]/g, '').slice(0, 20)} was deleted.
        </p>
      )}
      {!!payoutReqs && (
        <Link href="/admin/sellers/payout-accounts" className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-gold/50 bg-gold-light px-4 py-3 text-sm font-medium text-gold-text">
          <span>{payoutReqs} payout account change{payoutReqs > 1 ? 's' : ''} waiting for verification</span>
          <span aria-hidden="true">→</span>
        </Link>
      )}
      <Tabs items={TABS.map((t, i) => ({ href: listHref('/admin/sellers', { q }, { tab: t.key }), label: t.label, count: counts[i].count ?? 0, active: t.key === tab }))} />
      <div className="mb-4">
        <SearchBox q={q} placeholder="Shop name, shop ID, GSTIN, licence no., town, phone or email" keep={{ tab }} />
      </div>
      {sellers.length ? (
        <div className="flex flex-col gap-3">
          {sellers.map((s) => {
            const expired = !!s.licence_expiry && s.licence_expiry < today;
            const expiring = !expired && !!s.licence_expiry && s.licence_expiry <= soon;
            return (
              <div key={s.id} className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5 text-sm shadow-soft">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <Link href={`/admin/sellers/${s.id}`} className="text-base font-semibold">
                      {s.company_name}
                    </Link>{' '}
                    <span className="text-muted">· Shop {s.shop_id}</span>
                  </div>
                  <div className="flex gap-1.5">
                    {unverified.has(s.id) && <Badge tone="gold">Email not verified yet</Badge>}
                    {expired && <Badge tone="red">Licence expired</Badge>}
                    {expiring && <Badge tone="gold">Licence expires {s.licence_expiry}</Badge>}
                  </div>
                </div>
                <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[120px_1fr]">
                  {(
                    [
                      ['GSTIN', s.gst_number],
                      ['Phone', s.contact_phone],
                      ['Email', s.email || '—'],
                      ['Address', s.address],
                      ['Licence', `${s.licence_number} · valid until ${s.licence_expiry ?? '—'}`],
                    ] as const
                  ).map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-muted">{k}</dt>
                      <dd className="break-words font-medium">{v}</dd>
                    </div>
                  ))}
                </dl>
                <div className="flex flex-wrap items-center gap-3">
                  {links.get(s.id) ? (
                    <a href={links.get(s.id)} target="_blank" rel="noreferrer" className="btn-ghost min-h-[40px]">
                      📄 View licence copy
                    </a>
                  ) : (
                    <span className="text-muted">No licence copy uploaded</span>
                  )}
                  <Link href={`/admin/sellers/${s.id}`} className="font-medium">
                    Seller details →
                  </Link>
                </div>
                {s.admin_note && <p className="rounded-lg bg-cream px-3 py-2 text-muted">Note: {s.admin_note}</p>}
                <div className="border-t border-line pt-3">
                  <SellerReview id={s.id} status={s.status} name={s.company_name} expired={expired} emailUnverified={unverified.has(s.id)} />
                </div>
              </div>
            );
          })}
        </div>
      ) : q ? (
        <NoMatches filtered clearHref={href({ q: null })} empty="" />
      ) : (
        <Empty title={`No ${TABS.find((t) => t.key === tab)!.label.toLowerCase()} sellers`} href="/admin/sellers/new" cta="Add a seller" />
      )}
      <Pager page={page} total={total ?? 0} href={(n) => href({ page: String(n) })} />
    </div>
  );
}
