import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import type { BulkApplication, BulkStatus } from '@/lib/types';
import { Badge, Empty } from '@/components/ui';
import { PageHeader, Tabs } from '@/components/admin/kit';
import { dateTime } from '@/lib/format';
import { documentLinks, todayIST } from '@/lib/bulk';
import { BulkActions } from './BulkActions';
import { cleanSearch, listHref, NoMatches, pageOf, Pager, rangeOf, SearchBox } from '@/components/ListControls';

const TABS: { key: BulkStatus; label: string }[] = [
  { key: 'pending', label: 'Pending' },
  { key: 'renewal_pending', label: 'Renewal pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'suspended', label: 'Suspended' },
];

export const metadata = { title: 'Bulk buyers' };

export default async function AdminBulk({ searchParams }: { searchParams: { tab?: string; q?: string; page?: string } }) {
  const { supabase } = await requireAdmin();
  const tab = TABS.find((x) => x.key === searchParams.tab)?.key ?? 'pending';
  const q = cleanSearch(searchParams.q);
  const page = pageOf(searchParams.page);
  let list = supabase
    .from('bulk_applications')
    .select('*', { count: 'exact' })
    .eq('status', tab)
    .neq('document_paths', '{}')
    .order(tab === 'pending' || tab === 'renewal_pending' ? 'updated_at' : 'reviewed_at', { ascending: tab === 'pending' || tab === 'renewal_pending' });
  if (q) list = list.or(`shop_name.ilike.%${q}%,owner_name.ilike.%${q}%,application_no.ilike.%${q}%,city.ilike.%${q}%,gstin.ilike.%${q}%,licence_number.ilike.%${q}%,phone.ilike.%${q}%`);
  const [{ data, count: total }, ...counts] = await Promise.all([
    list.range(...rangeOf(page)),
    ...TABS.map((x) =>
      supabase.from('bulk_applications').select('id', { count: 'exact', head: true }).eq('status', x.key).neq('document_paths', '{}'),
    ),
  ]);
  const apps = (data ?? []) as BulkApplication[];
  const docs = new Map(await Promise.all(apps.map(async (a) => [a.id, await documentLinks(a.document_paths)] as const)));
  const today = todayIST();
  const href = (patch: Record<string, string | null>) => listHref('/admin/bulk', { tab, q }, patch);

  return (
    <div className="max-w-4xl">
      <PageHeader title="Bulk buyers" icon="users" sub="Licensed shop owners applying for bulk prices. Check the licence copy, expiry and GSTIN before approving." />
      <Tabs items={TABS.map((x, i) => ({ href: listHref('/admin/bulk', { q }, { tab: x.key }), label: x.label, count: counts[i].count ?? 0, active: x.key === tab }))} />
      <div className="mb-4">
        <SearchBox q={q} placeholder="Shop, owner, application no., city, GSTIN, licence no. or mobile" keep={{ tab }} />
      </div>

      {apps.length ? (
        <div className="flex flex-col gap-3">
          {apps.map((a) => {
            const expired = a.licence_expiry < today;
            return (
              <div key={a.id} className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5 text-sm shadow-soft">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-base font-semibold">
                      {a.shop_name} <span className="font-mono font-normal text-muted">· {a.application_no}</span>
                    </p>
                    <p className="text-muted">Applied {dateTime(a.created_at)}{a.reviewed_at ? ` · reviewed ${dateTime(a.reviewed_at)}` : ''}</p>
                  </div>
                  <div className="flex gap-1.5">
                    {expired && <Badge tone="red">Licence expired</Badge>}
                    {a.user_id && <Badge tone="green">Login linked</Badge>}
                  </div>
                </div>
                <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[140px_1fr]">
                  {(
                    [
                      ['Owner', a.owner_name],
                      ['Mobile', a.phone],
                      ['Email', a.email],
                      ['Address', `${a.address}, ${a.city}, ${a.state} ${a.pincode}`],
                      ['GSTIN', a.gstin],
                      ['Licence no.', a.licence_number],
                      ['Valid until', a.licence_expiry],
                    ] as const
                  ).map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-muted">{k}</dt>
                      <dd className={`break-words font-medium ${k === 'Valid until' && expired ? 'text-maroon' : ''} ${k === 'GSTIN' ? 'font-mono' : ''}`}>{v}</dd>
                    </div>
                  ))}
                </dl>
                <div className="flex flex-wrap gap-2">
                  {(docs.get(a.id) ?? []).map((d, i) => (
                    <a key={d.path} href={d.url ?? '#'} target="_blank" rel="noreferrer" className="btn-ghost min-h-[40px]">
                      📄 {i === 0 ? 'Licence' : `Document ${i + 1}`}
                    </a>
                  ))}
                  <span className="self-center text-xs text-muted">Links expire in 10 minutes. Reload for new ones.</span>
                </div>
                {a.admin_note && <p className="rounded-lg bg-cream px-3 py-2 text-[#4A4238]">Note: {a.admin_note}</p>}
                <BulkActions id={a.id} status={a.status} shop={a.shop_name} expired={expired} />
              </div>
            );
          })}
        </div>
      ) : q ? (
        <NoMatches filtered clearHref={href({ q: null })} empty="" />
      ) : (
        <Empty title={`No ${TABS.find((x) => x.key === tab)!.label.toLowerCase()} applications`} />
      )}
      <Pager page={page} total={total ?? 0} href={(n) => href({ page: String(n) })} />
    </div>
  );
}
