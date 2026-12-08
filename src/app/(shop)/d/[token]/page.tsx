import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getSession } from '@/lib/auth';
import { cleanToken, tokenHash } from '@/lib/delivery-core';
import { clientIp, limit, record, usage } from '@/lib/rate-limit';
import { flushWhatsappQueue } from '@/lib/whatsapp';
import { SUB_STATUS } from '@/lib/format';
import type { SubOrderStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';
// The token is in the URL: keep it out of search engines and out of Referer headers.
export const metadata: Metadata = { title: 'Parcel delivery', robots: { index: false, follow: false }, referrer: 'no-referrer' };

type Result =
  | {
      ok: true;
      already_delivered: boolean;
      order_id: string;
      order_no: string;
      shop_id: string;
      lr: string | null;
      items: number;
      handover_code: string;
      issue_until: string;
      order_completed: boolean;
      others: { shop_id: string; status: SubOrderStatus; lr: string | null }[];
    }
  | { ok: false; error: 'login' | 'not_found' | 'revoked' | 'wrong_account' | 'not_dispatched' | 'cancelled'; order_id?: string };

/**
 * Parcel QR landing page (0020). Logged-in owner: marks that shop's part delivered at once and shows the
 * handover code for the lorry office. Anyone else learns only that they need the order's account.
 */
export default async function ParcelScan({ params }: { params: { token: string } }) {
  const token = cleanToken(params.token);
  if (!token) return <Note title="This QR code isn't valid" body="Scan the QR code printed on the crackers.org.in parcel label." />;
  const s = await getSession();
  if (!s.user) redirect(`/login?next=${encodeURIComponent(`/d/${token}`)}`);

  const failKey = `scanfail:${clientIp()}`;
  const fails = await usage(failKey, 600);
  if (fails.count >= 5) return <Note title="Too many tries" body={`Please wait ${Math.ceil(fails.retryAfter / 60)} minutes and scan again.`} />;
  const scans = await limit([{ key: `scan:${s.user.id}`, max: 10, windowSec: 3600 }]);
  if (!scans.ok) return <Note title="Too many scans" body="Please wait a while and scan again, or contact support." />;

  const { data, error } = await s.supabase.rpc('customer_confirm_by_token', { p_token_hash: tokenHash(token) });
  if (error) return <Note title="Something went wrong" body="Please scan again in a moment." />;
  const r = data as Result;

  if (!r.ok) {
    if (r.error === 'not_found') await record(failKey);
    const notes: Record<typeof r.error, [string, string]> = {
      login: ['Please log in', 'Log in with the mobile number used for the order.'],
      not_found: ["We couldn't find this parcel", 'Check that you scanned the crackers.org.in label on the box.'],
      revoked: ['This label was replaced', 'The shop printed a new label for this parcel. Scan the newest label, or contact support.'],
      wrong_account: ['This parcel belongs to another account', 'Log in with the mobile number used for the order.'],
      not_dispatched: ['Not dispatched yet', "The seller hasn't dispatched this parcel yet."],
      cancelled: ['This part was cancelled', 'The shop cancelled these items. Check your order for the refund.'],
    };
    const [title, body] = notes[r.error];
    return <Note title={title} body={body} orderId={r.order_id} switchAccount={r.error === 'wrong_account'} />;
  }

  if (!r.already_delivered) await flushWhatsappQueue();
  const onWay = r.others.filter((x) => x.status !== 'delivered' && x.status !== 'cancelled');

  return (
    <div className="mx-auto flex max-w-md flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5 shadow-soft">
        <p className="text-sm text-muted">Order {r.order_no}</p>
        <ul className="flex flex-col gap-2">
          <li className="rounded-xl bg-[#EEF7EF] p-3">
            <p className="font-semibold">
              ✅ Shop {r.shop_id} — parcel {r.already_delivered ? 'already' : ''} delivered
            </p>
            <p className="text-sm text-[#4A4238]">
              {r.items} item{r.items === 1 ? '' : 's'}
              {r.lr ? `, LR ${r.lr}` : ''}
            </p>
          </li>
          {r.others.map((x) => (
            <li key={x.shop_id} className="rounded-xl bg-[#F7F5F0] p-3">
              <p className="font-semibold">
                {x.status === 'delivered' ? '✅' : x.status === 'cancelled' ? '✖' : '⏳'} Shop {x.shop_id} —{' '}
                {x.status === 'dispatched' ? 'still on the way' : x.status === 'delivered' ? 'delivered' : SUB_STATUS[x.status].label.toLowerCase()}
              </p>
              {x.lr && <p className="text-sm text-[#4A4238]">LR {x.lr}</p>}
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col items-center gap-1 rounded-2xl border-2 border-navy bg-white p-5 text-center">
        <p className="text-sm font-medium">Handover code</p>
        <p className="num text-5xl font-bold tracking-[0.4em] text-navy" aria-label={`Handover code ${r.handover_code.split('').join(' ')}`}>
          {r.handover_code}
        </p>
        <p className="text-sm text-muted">Show this to the lorry office staff. It must match the code on the LR.</p>
      </div>

      <p className="text-center text-sm">
        {r.order_completed ? 'All parts of your order are delivered. Happy celebrations! 🎆' : onWay.length ? `${onWay.length} more parcel(s) still on the way.` : ''}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Link href={`/orders/${r.order_id}`} className="btn-primary min-h-[44px]">
          View order
        </Link>
        <Link href={`/orders/${r.order_id}`} className="btn-ghost min-h-[44px]">
          Something wrong? Report a problem
        </Link>
      </div>
      <p className="text-center text-xs text-muted">
        You can report a problem until {new Date(r.issue_until).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}.
      </p>
    </div>
  );
}

function Note({ title, body, orderId, switchAccount }: { title: string; body: string; orderId?: string; switchAccount?: boolean }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-2xl border border-line bg-white p-6 text-center shadow-soft">
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="text-[#4A4238]">{body}</p>
      {orderId && (
        <Link href={`/orders/${orderId}`} className="btn-primary min-h-[44px]">
          View order
        </Link>
      )}
      {switchAccount && (
        <Link href="/account" className="btn-ghost min-h-[44px]">
          My account (log out and switch)
        </Link>
      )}
    </div>
  );
}
