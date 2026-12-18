import { PageHeader } from '@/components/admin/kit';
import Link from 'next/link';
import { requireOwner } from '@/lib/auth';
import { dateTime } from '@/lib/format';
import { Empty } from '@/components/ui';
import { cleanSearch, FilterChips, listHref, NoMatches, pageOf, Pager, PER_PAGE, rangeOf, SearchBox } from '@/components/ListControls';

export const metadata = { title: 'Activity log' };

const LABELS: Record<string, string> = {
  'payment.confirm': 'Confirmed payment',
  'payment.reject': 'Rejected payment',
  'payment.remind': 'Sent payment reminder',
  'seller.create': 'Added seller',
  'seller.approved': 'Approved seller',
  'seller.rejected': 'Rejected seller',
  'seller.suspended': 'Suspended seller',
  'seller.commission': 'Changed commission',
  'seller.phone': 'Changed shop mobile',
  'referral.approve': 'Approved referred seller',
  'referral.reject': 'Rejected referred seller',
  'seller.delete': 'Deleted seller',
  'admin.phone': 'Changed admin mobile',
  'payout_account.approve': 'Approved payout account',
  'payout_account.reject': 'Rejected payout account',
  'seller.login_email': 'Emailed seller a login code',
  'seller.login_whatsapp': 'Sent seller a setup link on WhatsApp',
  'shop.nudge': 'Nudged shop',
  'refund.done': 'Marked refund done',
  'payout.create': 'Created payouts',
  'payout.paid': 'Marked payout paid',
  'payout.delete': 'Undid payout',
  'admin.set_level': 'Changed admin access',
};

const KINDS = [
  { key: 'payments', label: 'Payments', prefix: ['payment.'] },
  { key: 'sellers', label: 'Sellers', prefix: ['seller.', 'referral.', 'shop.', 'payout_account.'] },
  { key: 'money', label: 'Payouts & refunds', prefix: ['payout.', 'refund.'] },
  { key: 'admins', label: 'Admins', prefix: ['admin.'] },
];

function link(type: string | null, id: string | null) {
  if (!id) return null;
  if (type === 'order') return `/admin/orders/${id}`;
  if (type === 'seller') return `/admin/sellers/${id}`;
  if (type === 'payout') return '/admin/payouts?tab=paid';
  if (type === 'refund') return '/admin/refunds?tab=done';
  return null;
}

export default async function Activity({ searchParams }: { searchParams: { who?: string; q?: string; kind?: string; page?: string } }) {
  const { supabase } = await requireOwner();
  const q = cleanSearch(searchParams.q);
  const page = pageOf(searchParams.page);
  const who = searchParams.who && /^[0-9a-f-]{36}$/.test(searchParams.who) ? searchParams.who : undefined;
  const kind = KINDS.find((k) => k.key === searchParams.kind);
  let list = supabase.from('admin_activity').select('*', { count: 'exact' }).order('created_at', { ascending: false });
  if (who) list = list.eq('actor_id', who);
  if (kind) list = list.or(kind.prefix.map((x) => `action.like.${x}*`).join(','));
  if (q) {
    // Match the readable labels ("Confirmed payment") as well as the raw action names.
    const needle = q.toLowerCase();
    const keys = Object.entries(LABELS).filter(([k, v]) => v.toLowerCase().includes(needle) || k.includes(needle)).map(([k]) => k);
    list = list.or([`action.ilike.%${q}%`, ...(keys.length ? [`action.in.(${keys.join(',')})`] : [])].join(','));
  }
  const [{ data, count: total }, { data: admins }] = await Promise.all([list.range(...rangeOf(page, PER_PAGE * 2)), supabase.from('profiles').select('id, full_name').eq('role', 'admin')]);
  const href = (patch: Record<string, string | null>) => listHref('/admin/activity', { who, kind: kind?.key, q }, patch);
  const nameOf = new Map((admins ?? []).map((a) => [a.id, a.full_name ?? 'Admin']));
  // Only link to sellers and orders that still exist; deleted ones used to open a 404.
  const ids = (t: string) =>
    Array.from(new Set((data ?? []).filter((e) => e.target_type === t && e.target_id).map((e) => e.target_id as string)));
  const sellerIds = ids('seller');
  const orderIds = ids('order');
  const [{ data: sellersLeft }, { data: ordersLeft }] = await Promise.all([
    sellerIds.length ? supabase.from('sellers').select('id').in('id', sellerIds) : Promise.resolve({ data: [] as { id: string }[] }),
    orderIds.length ? supabase.from('orders').select('id').in('id', orderIds) : Promise.resolve({ data: [] as { id: string }[] }),
  ]);
  const exists = new Set([...(sellersLeft ?? []), ...(ordersLeft ?? [])].map((r) => r.id as string));

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <PageHeader icon="activity" title="Activity log" sub="Who did what, newest first. Kept for every admin action that changes money or approvals." />
      <SearchBox q={q} placeholder="What was done, e.g. payout, commission, approved" keep={{ who, kind: kind?.key }} />
      <FilterChips
        label="Who"
        items={[{ href: href({ who: null }), label: 'Everyone', active: !who }, ...(admins ?? []).map((a) => ({ href: href({ who: a.id }), label: a.full_name ?? 'Admin', active: who === a.id }))]}
      />
      <FilterChips
        label="Type"
        items={[{ href: href({ kind: null }), label: 'All', active: !kind }, ...KINDS.map((k) => ({ href: href({ kind: k.key }), label: k.label, active: kind?.key === k.key }))]}
      />
      {data?.length ? (
        <ol className="flex flex-col divide-y divide-[#F0E9DC] overflow-hidden rounded-2xl border border-line bg-white text-sm shadow-soft">
          {data.map((e) => {
            const gone = (e.target_type === 'seller' || e.target_type === 'order') && !!e.target_id && !exists.has(e.target_id);
            const href = gone ? null : link(e.target_type, e.target_id);
            const d = (e.details ?? {}) as Record<string, unknown>;
            const extra = Object.entries(d)
              .filter(([, v]) => v !== null && v !== '')
              .map(([k, v]) => `${k}: ${String(v)}`)
              .join(' · ');
            return (
              <li key={e.id} className="flex flex-col gap-0.5 p-3">
                <p>
                  <span className="font-semibold">{nameOf.get(e.actor_id) ?? 'Someone'}</span> · {LABELS[e.action] ?? e.action}
                  {href && (
                    <>
                      {' '}
                      · <Link href={href}>open</Link>
                    </>
                  )}
                  {gone && <span className="text-muted"> · ({e.target_type} deleted)</span>}
                </p>
                <p className="text-xs text-muted">
                  {dateTime(e.created_at)}
                  {extra && ` · ${extra}`}
                </p>
              </li>
            );
          })}
        </ol>
      ) : q || who || kind ? (
        <NoMatches filtered clearHref="/admin/activity" empty="" />
      ) : (
        <Empty title="Nothing logged yet" />
      )}
      <Pager page={page} total={total ?? 0} per={PER_PAGE * 2} href={(n) => href({ page: String(n) })} />
    </div>
  );
}
