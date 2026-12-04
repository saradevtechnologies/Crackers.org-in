import { PageHeader } from '@/components/admin/kit';
import Link from 'next/link';
import { requireOwner } from '@/lib/auth';
import { dateTime } from '@/lib/format';
import { Empty, } from '@/components/ui';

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

function link(type: string | null, id: string | null) {
  if (!id) return null;
  if (type === 'order') return `/admin/orders/${id}`;
  if (type === 'seller') return `/admin/sellers/${id}`;
  if (type === 'payout') return '/admin/payouts?tab=paid';
  if (type === 'refund') return '/admin/refunds?tab=done';
  return null;
}

export default async function Activity({ searchParams }: { searchParams: { who?: string } }) {
  const { supabase } = await requireOwner();
  let q = supabase.from('admin_activity').select('*').order('created_at', { ascending: false }).limit(300);
  if (searchParams.who && /^[0-9a-f-]{36}$/.test(searchParams.who)) q = q.eq('actor_id', searchParams.who);
  const [{ data }, { data: admins }] = await Promise.all([q, supabase.from('profiles').select('id, full_name').eq('role', 'admin')]);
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
      <div className="flex flex-wrap gap-2 text-sm">
        <Link href="/admin/activity" className={`rounded-full border px-3 py-1.5 ${!searchParams.who ? 'border-navy bg-navy text-white hover:text-white' : 'border-line bg-white'}`}>
          Everyone
        </Link>
        {(admins ?? []).map((a) => (
          <Link
            key={a.id}
            href={`/admin/activity?who=${a.id}`}
            className={`rounded-full border px-3 py-1.5 ${searchParams.who === a.id ? 'border-navy bg-navy text-white hover:text-white' : 'border-line bg-white'}`}
          >
            {a.full_name ?? 'Admin'}
          </Link>
        ))}
      </div>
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
      ) : (
        <Empty title="Nothing logged yet" />
      )}
    </div>
  );
}
