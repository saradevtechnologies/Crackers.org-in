import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { ORDER_STATUS, dateTime, inr } from '@/lib/format';
import { cleanQuery } from '@/lib/admin-search';
import type { Order, OrderStatus } from '@/lib/types';
import { Chips, EmptyState, PageHeader, Pill, type Tone } from '@/components/admin/kit';
import { Icon } from '@/components/ui';
import { LiveRefresh } from '@/components/LiveRefresh';

export const metadata = { title: 'All orders' };

const PER_PAGE = 50;
const TONE: Record<string, Tone> = { gold: 'warn', green: 'good', blue: 'info', red: 'bad', gray: 'neutral' };

export default async function AdminOrders({ searchParams }: { searchParams: { status?: string; q?: string; type?: string; page?: string } }) {
  const { supabase } = await requireAdmin();
  const status = searchParams.status && searchParams.status in ORDER_STATUS ? (searchParams.status as OrderStatus) : null;
  const type = searchParams.type === 'bulk' || searchParams.type === 'retail' ? searchParams.type : null;
  const q = cleanQuery(searchParams.q ?? '');
  const page = Math.max(1, Number(searchParams.page) || 1);

  let query = supabase.from('orders').select('*', { count: 'exact' }).order('created_at', { ascending: false });
  if (status) query = query.eq('status', status);
  if (type) query = query.eq('order_type', type);
  if (q) {
    const digits = q.replace(/\D/g, '');
    if (/^ORD-?\d+$/i.test(q)) query = query.eq('order_no', `ORD-${digits}`);
    else if (digits.length >= 4 && digits.length === q.replace(/[\s+-]/g, '').length) query = query.ilike('ship_phone', `%${digits.slice(-10)}%`);
    else query = query.ilike('ship_name', `%${q}%`);
  }
  const { data, count } = await query.range((page - 1) * PER_PAGE, page * PER_PAGE - 1);
  const orders = (data ?? []) as Order[];
  const pages = Math.max(1, Math.ceil((count ?? 0) / PER_PAGE));

  const href = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const merged = { status, type, q: q || null, page: null, ...patch } as Record<string, string | null>;
    Object.entries(merged).forEach(([k, v]) => v && p.set(k, v));
    return `/admin/orders${p.size ? `?${p}` : ''}`;
  };

  return (
    <div className="flex flex-col">
      <LiveRefresh delay={1500} tables={[{ table: 'orders' }, { table: 'sub_orders' }]} />
      <PageHeader title="All orders" icon="list" sub={`${count ?? 0} order${count === 1 ? '' : 's'}${status ? ` · ${ORDER_STATUS[status].label}` : ''}`} />

      <div className="mb-4 flex flex-col gap-3">
        <form className="flex flex-wrap gap-2">
          <label className="flex min-h-[44px] min-w-[220px] flex-1 items-center gap-2 rounded-xl border border-line bg-white px-3 shadow-soft focus-within:border-gold focus-within:shadow-glow">
            <Icon name="search" size={16} className="text-muted" />
            <span className="sr-only">Search orders</span>
            <input name="q" defaultValue={q} placeholder="Order no., phone or customer name" className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none" />
          </label>
          {status && <input type="hidden" name="status" value={status} />}
          {type && <input type="hidden" name="type" value={type} />}
          <button className="btn-primary min-h-[44px]">Search</button>
        </form>
        <Chips
          label="Status"
          items={[
            { href: href({ status: null }), label: 'All', active: !status },
            ...(Object.keys(ORDER_STATUS) as OrderStatus[]).map((s) => ({ href: href({ status: s }), label: ORDER_STATUS[s].label, active: status === s })),
          ]}
        />
        <Chips
          label="Type"
          items={[
            { href: href({ type: null }), label: 'All', active: !type },
            { href: href({ type: 'retail' }), label: 'Retail', active: type === 'retail' },
            { href: href({ type: 'bulk' }), label: 'Bulk', active: type === 'bulk' },
          ]}
        />
      </div>

      {orders.length ? (
        <>
          {/* Desktop table */}
          <div className="table-wrap hidden md:block">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Placed</th>
                  <th>Customer</th>
                  <th>Place</th>
                  <th className="text-right">Total</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id} className="relative">
                    <td>
                      <Link href={`/admin/orders/${o.id}`} className="font-semibold after:absolute after:inset-0">
                        {o.order_no}
                      </Link>
                      {o.order_type === 'bulk' && <span className="ml-1.5 rounded-full bg-[#EAF0FA] px-1.5 py-0.5 text-[10px] font-bold text-[#1E3A6B]">BULK</span>}
                    </td>
                    <td className="whitespace-nowrap text-muted">{dateTime(o.created_at)}</td>
                    <td>
                      <span className="font-medium">{o.ship_name}</span>
                      <span className="num block text-xs text-muted">{o.ship_phone}</span>
                    </td>
                    <td className="text-muted">
                      {o.ship_city}, {o.ship_state}
                    </td>
                    <td className="num text-right font-semibold">{inr(o.total)}</td>
                    <td>
                      <Pill tone={TONE[ORDER_STATUS[o.status].tone]}>{ORDER_STATUS[o.status].label}</Pill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Phone cards */}
          <ul className="flex flex-col gap-2 md:hidden">
            {orders.map((o) => (
              <li key={o.id}>
                <Link href={`/admin/orders/${o.id}`} className="flex items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3 text-navy shadow-soft hover:text-navy">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold">{o.order_no}</span>
                      <span className="num font-bold">{inr(o.total)}</span>
                    </span>
                    <span className="block truncate text-xs text-muted">
                      {o.ship_name} · {o.ship_city} · {dateTime(o.created_at)}
                    </span>
                    <span className="mt-1 flex gap-1.5">
                      <Pill tone={TONE[ORDER_STATUS[o.status].tone]}>{ORDER_STATUS[o.status].label}</Pill>
                      {o.order_type === 'bulk' && <Pill tone="info" dot={false}>BULK</Pill>}
                    </span>
                  </span>
                  <Icon name="chevron" size={16} className="text-[#C9BFAE]" />
                </Link>
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <nav className="mt-4 flex items-center justify-center gap-2 text-sm" aria-label="Pages">
              {page > 1 && (
                <Link href={href({ page: String(page - 1) })} className="btn-ghost min-h-[40px]">
                  ‹ Newer
                </Link>
              )}
              <span className="num px-2 text-muted">
                Page {page} of {pages}
              </span>
              {page < pages && (
                <Link href={href({ page: String(page + 1) })} className="btn-ghost min-h-[40px]">
                  Older ›
                </Link>
              )}
            </nav>
          )}
        </>
      ) : (
        <EmptyState icon="search" title="No orders match" body="Try another status, or clear the search." action={<Link href="/admin/orders" className="btn-ghost">Clear filters</Link>} />
      )}
    </div>
  );
}
