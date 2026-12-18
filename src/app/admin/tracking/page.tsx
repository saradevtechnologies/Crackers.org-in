import Link from 'next/link';
import { cleanSearch } from '@/components/ListControls';
import { requireAdmin } from '@/lib/auth';
import { age, getLateRules } from '@/lib/admin-data';
import { inr } from '@/lib/format';
import { INDIAN_STATES } from '@/lib/validate';
import type { SubOrderStatus } from '@/lib/types';
import { PageHeader } from '@/components/admin/kit';
import { Icon } from '@/components/ui';
import { NudgeButton } from './NudgeButton';
import { ActionButton } from '@/components/ActionButton';
import { confirmDelivery } from '../actions';
import { DELIVERED_VIA, ISSUE_TYPES } from '@/lib/delivery-messages';
import type { DeliveredVia, IssueType } from '@/lib/types';
import { LiveRefresh } from '@/components/LiveRefresh';

export const metadata = { title: 'Order tracking' };

const STAGES: { key: SubOrderStatus; label: string; icon: 'card' | 'box' | 'truck' | 'check'; accent: string }[] = [
  { key: 'confirmed', label: 'Paid, to pack', icon: 'card', accent: 'bg-gold' },
  { key: 'packed', label: 'Packed', icon: 'box', accent: 'bg-[#3B6BC4]' },
  { key: 'dispatched', label: 'Waiting for scan', icon: 'truck', accent: 'bg-[#7A5AC4]' },
  { key: 'delivered', label: 'Delivered (7 days)', icon: 'check', accent: 'bg-[#2E8B57]' },
];

type Row = {
  id: string;
  order_id: string;
  seller_id: string;
  shop_id: string;
  status: SubOrderStatus;
  subtotal: number;
  lr_number: string | null;
  transport_name: string | null;
  dispatched_at: string | null;
  delivered_at: string | null;
  packed_at: string | null;
  issue_status: 'none' | 'open' | 'resolved';
  issue_type: IssueType | null;
  issue_note: string | null;
  delivered_via: DeliveredVia | null;
  reminder_count: number;
  order_type: string;
  orders: { order_no: string; confirmed_at: string | null; ship_name: string; ship_city: string; ship_state: string };
};

export default async function Tracking({ searchParams }: { searchParams: { shop?: string; state?: string; type?: string; late?: string; q?: string; all?: string; issue?: string } }) {
  const { supabase } = await requireAdmin();
  const rules = await getLateRules();
  const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString();

  let q = supabase
    .from('sub_orders')
    .select('id, order_id, seller_id, shop_id, status, subtotal, lr_number, transport_name, dispatched_at, delivered_at, packed_at, issue_status, issue_type, issue_note, delivered_via, reminder_count, order_type, orders!inner(order_no, confirmed_at, ship_name, ship_city, ship_state)')
    .in('status', ['confirmed', 'packed', 'dispatched', 'delivered'])
    .or(`status.neq.delivered,delivered_at.gte.${weekAgo}`)
    .order('created_at', { ascending: true })
    .limit(1000);
  if (searchParams.shop && /^\d{5}$/.test(searchParams.shop)) q = q.eq('shop_id', searchParams.shop);
  if (searchParams.state && INDIAN_STATES.includes(searchParams.state)) q = q.eq('orders.ship_state', searchParams.state);
  if (searchParams.type === 'bulk' || searchParams.type === 'retail') q = q.eq('order_type', searchParams.type);
  const { data } = await q;
  const rows = (data ?? []) as unknown as Row[];

  const sellerIds = Array.from(new Set(rows.map((r) => r.seller_id)));
  const { data: sellers } = sellerIds.length
    ? await supabase.from('sellers').select('id, contact_phone, company_name').in('id', sellerIds)
    : { data: [] };
  const phoneOf = new Map((sellers ?? []).map((s) => [s.id, s.contact_phone as string]));

  const now = Date.now();
  const lateness = (r: Row): 'late' | 'warn' | null => {
    if (r.status === 'confirmed' || r.status === 'packed') {
      const since = r.orders.confirmed_at ? (now - new Date(r.orders.confirmed_at).getTime()) / 86400_000 : 0;
      return since > rules.dispatchDays ? 'late' : since > rules.dispatchDays * 0.5 ? 'warn' : null;
    }
    if (r.status === 'dispatched') {
      const since = r.dispatched_at ? (now - new Date(r.dispatched_at).getTime()) / 86400_000 : 0;
      return since > rules.deliveryDays ? 'late' : since > rules.deliveryDays * 0.7 ? 'warn' : null;
    }
    return null;
  };
  const lateOnly = searchParams.late === 'dispatch' || searchParams.late === 'delivery' || searchParams.late === '1';
  const search = cleanSearch(searchParams.q).toLowerCase();
  const COLUMN_CAP = 30;
  const showAll = searchParams.all === '1';
  const shown = rows.filter((r) => {
    if (search && ![r.orders.order_no, r.orders.ship_name, r.orders.ship_city, r.lr_number ?? '', r.transport_name ?? '', r.shop_id].some((v) => v.toLowerCase().includes(search))) return false;
    if (searchParams.issue === '1' && r.issue_status !== 'open') return false;
    if (!lateOnly) return true;
    if (lateness(r) !== 'late') return false;
    if (searchParams.late === 'dispatch') return r.status === 'confirmed' || r.status === 'packed';
    if (searchParams.late === 'delivery') return r.status === 'dispatched';
    return true;
  });
  const shops = Array.from(new Set(rows.map((r) => r.shop_id))).sort();

  return (
    <div className="flex flex-col gap-4">
      <LiveRefresh delay={1500} tables={[{ table: 'orders' }, { table: 'sub_orders' }]} />
      <PageHeader
        title="Order tracking"
        icon="truck"
        sub={`Late = not dispatched ${rules.dispatchDays} days after payment, or not collected ${rules.deliveryDays} days after dispatch. Customers confirm receipt themselves; red notes mean they said it hasn't arrived.`}
        summary={[
          { label: 'In progress', value: rows.filter((r) => r.status !== 'delivered').length },
          { label: 'Late to dispatch', value: rows.filter((r) => (r.status === 'confirmed' || r.status === 'packed') && lateness(r) === 'late').length, tone: 'bad' },
          { label: 'Not collected', value: rows.filter((r) => r.status === 'dispatched' && lateness(r) === 'late').length, tone: 'warn' },
          { label: 'Open problems', value: rows.filter((r) => r.issue_status === 'open').length, tone: 'bad' },
          { label: 'Delivered (7 d)', value: rows.filter((r) => r.status === 'delivered').length, tone: 'good' },
        ]}
      />

      <form className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-white p-2 text-sm shadow-soft">
        <input name="q" defaultValue={searchParams.q ?? ''} placeholder="Order no., customer, town or LR no." aria-label="Search" className="input h-11 min-w-[200px] flex-1" />
        <select name="shop" defaultValue={searchParams.shop ?? ''} className="input h-11 w-36" aria-label="Shop">
          <option value="">All shops</option>
          {shops.map((s) => (
            <option key={s} value={s}>
              Shop {s}
            </option>
          ))}
        </select>
        <select name="state" defaultValue={searchParams.state ?? ''} className="input h-11 w-44" aria-label="State">
          <option value="">All states</option>
          {INDIAN_STATES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select name="type" defaultValue={searchParams.type ?? ''} className="input h-11 w-36" aria-label="Order type">
          <option value="">Bulk + retail</option>
          <option value="bulk">Bulk only</option>
          <option value="retail">Retail only</option>
        </select>
        <label className="flex min-h-[44px] items-center gap-2 rounded-full border border-line bg-white px-3">
          <input type="checkbox" name="late" value="1" defaultChecked={lateOnly} className="h-4 w-4 accent-maroon" /> Late only
        </label>
        <button className="btn-primary min-h-[44px]">Show</button>
        <Link href="/admin/tracking" className="text-muted">
          Clear
        </Link>
      </form>

      <div className="grid gap-4 lg:grid-cols-4">
        {STAGES.map((st) => {
          const all = shown.filter((r) => r.status === st.key);
          const items = showAll ? all : all.slice(0, COLUMN_CAP);
          return (
            <section key={st.key} className="flex flex-col gap-2 rounded-2xl bg-[#EFEBE4]/70 p-2.5">
              <h2 className="flex items-center justify-between gap-2 px-1.5 py-1 text-sm font-semibold text-navy">
                <span className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${st.accent}`} aria-hidden="true" />
                  <Icon name={st.icon} size={16} /> {st.label}
                </span>
                <span className="num rounded-full bg-white px-2 text-xs font-bold">{all.length}</span>
              </h2>
              {items.map((r) => {
                const l = lateness(r);
                const since = r.status === 'dispatched' ? r.dispatched_at : r.status === 'delivered' ? r.delivered_at : r.orders.confirmed_at;
                return (
                  <div
                    key={r.id}
                    className={`relative flex flex-col gap-1.5 overflow-hidden rounded-xl border bg-white p-3 pl-4 text-sm shadow-soft ${
                      l === 'late' ? 'border-[#F1CFCF]' : l === 'warn' ? 'border-[#F1DDA8]' : 'border-line'
                    }`}
                  >
                    {l && <span className={`absolute inset-y-0 left-0 w-1 ${l === 'late' ? 'bg-maroon' : 'bg-gold'}`} aria-hidden="true" />}
                    <div className="flex items-center justify-between gap-2">
                      <Link href={`/admin/orders/${r.order_id}`} className="font-semibold">
                        {r.orders.order_no}
                      </Link>
                      <span className={`num rounded-full px-2 py-0.5 text-[11px] font-bold ${l === 'late' ? 'bg-[#FCEBEB] text-[#8A1717]' : l === 'warn' ? 'bg-[#FDF3DC] text-[#7A5410]' : 'bg-[#F1EEE8] text-[#5E5447]'}`}>
                        {l === 'late' ? 'LATE · ' : ''}
                        {age(since)}
                      </span>
                    </div>
                    <p className="text-xs text-muted">
                      Shop {r.shop_id} · {r.orders.ship_name}, {r.orders.ship_city} · {inr(r.subtotal)}
                      {r.order_type === 'bulk' && <span className="ml-1 rounded bg-[#E8EEF8] px-1 font-semibold text-[#1E3A6B]">BULK</span>}
                    </p>
                    {r.lr_number && (
                      <p className="text-xs">
                        {r.transport_name} · LR <span className="font-mono">{r.lr_number}</span>
                      </p>
                    )}
                    {r.status === 'dispatched' && r.dispatched_at && (
                      <p className="text-xs text-muted">
                        Day {Math.floor((now - new Date(r.dispatched_at).getTime()) / 86400_000)} since dispatch · {r.reminder_count} reminder{r.reminder_count === 1 ? '' : 's'}
                      </p>
                    )}
                    {r.status === 'delivered' && r.delivered_via && (
                      <span className="w-fit rounded-full bg-[#E9F5EE] px-2 py-0.5 text-[11px] font-semibold text-[#1D5A37]">{DELIVERED_VIA[r.delivered_via].en}</span>
                    )}
                    {r.issue_status === 'open' && (
                      <Link href={`/admin/orders/${r.order_id}`} className="rounded-lg bg-[#FCEBEB] px-2 py-1 text-xs text-[#8A1717]">
                        Problem: {r.issue_type ? ISSUE_TYPES[r.issue_type].en : 'reported'}
                        {r.issue_note ? ` · ${r.issue_note}` : ''}
                      </Link>
                    )}
                    {r.status !== 'delivered' && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <NudgeButton id={r.id} />
                        {phoneOf.get(r.seller_id) && (
                          <a href={`tel:${phoneOf.get(r.seller_id)}`} className="btn-ghost min-h-[40px] px-3 text-xs">
                            <Icon name="phone" size={14} /> Call
                          </a>
                        )}
                        {r.status === 'dispatched' && (
                      <ActionButton
                        action={confirmDelivery.bind(null, r.id)}
                        label="Confirm delivery"
                        className="btn-ghost min-h-[40px] px-3 text-xs"
                        confirm="Confirm this parcel is delivered?"
                        askReason="How did you check?"
                        reasons={['Customer confirmed on call', 'Lorry office confirmed pickup', 'Legacy OTP order']}
                        done="Confirmed. The customer and shop were told."
                      />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              {items.length < all.length && (
                <Link href={`/admin/tracking?${new URLSearchParams({ ...Object.fromEntries(Object.entries(searchParams).filter(([, v]) => typeof v === 'string' && v)), all: '1' } as Record<string, string>)}`} className="btn-ghost min-h-[40px] text-xs">
                  Show all {all.length}
                </Link>
              )}
              {!items.length && <p className="rounded-xl border border-dashed border-[#DCD3C2] px-3 py-6 text-center text-xs text-muted">Nothing here</p>}
            </section>
          );
        })}
      </div>
    </div>
  );
}
