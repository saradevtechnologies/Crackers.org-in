import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { age, getAdminCounts } from '@/lib/admin-data';
import { inr } from '@/lib/format';
import { ErrorNote, Icon, type IconName } from '@/components/ui';
import { EmptyState, PageHeader, Panel, StatCard } from '@/components/admin/kit';
import { LiveRefresh } from '@/components/LiveRefresh';

export const metadata = { title: 'Admin dashboard' };

/** Start of the current Indian financial year (1 April), used as "this season". */
function seasonStart() {
  const now = new Date();
  const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return new Date(Date.UTC(y, 3, 1) - 5.5 * 3600_000).toISOString();
}

function todayStartIST() {
  const ist = new Date(Date.now() + 5.5 * 3600_000);
  ist.setUTCHours(0, 0, 0, 0);
  return new Date(ist.getTime() - 5.5 * 3600_000).toISOString();
}

export default async function AdminHome({ searchParams }: { searchParams: { denied?: string } }) {
  const { supabase, profile } = await requireAdmin();
  const c = await getAdminCounts();
  const today = todayStartIST();
  const season = seasonStart();

  const [todayOrders, todayConfirmed, todayDispatched, seasonSubs, seasonItems] = await Promise.all([
    supabase.from('orders').select('total').gte('created_at', today).neq('status', 'cancelled'),
    supabase.from('orders').select('total').gte('confirmed_at', today),
    supabase.from('sub_orders').select('id', { count: 'exact', head: true }).gte('dispatched_at', today),
    supabase
      .from('sub_orders')
      .select('shop_id, subtotal, orders!inner(status, confirmed_at)')
      .neq('status', 'cancelled')
      .in('orders.status', ['confirmed', 'completed'])
      .gte('orders.confirmed_at', season)
      .limit(10000),
    supabase
      .from('order_items')
      .select('name, qty, price, sub_orders!inner(status, orders!inner(status, confirmed_at))')
      .neq('sub_orders.status', 'cancelled')
      .in('sub_orders.orders.status', ['confirmed', 'completed'])
      .gte('sub_orders.orders.confirmed_at', season)
      .limit(20000),
  ]);

  const sum = (rows: { total: number }[] | null) => (rows ?? []).reduce((s, r) => s + Number(r.total), 0);
  const byShop = new Map<string, number>();
  (seasonSubs.data ?? []).forEach((s) => byShop.set(s.shop_id, (byShop.get(s.shop_id) ?? 0) + Number(s.subtotal)));
  const seasonTotal = Array.from(byShop.values()).reduce((a, b) => a + b, 0);
  const topShops = Array.from(byShop.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const byProduct = new Map<string, { qty: number; value: number }>();
  (seasonItems.data ?? []).forEach((i) => {
    const p = byProduct.get(i.name) ?? { qty: 0, value: 0 };
    p.qty += i.qty;
    p.value += i.qty * Number(i.price);
    byProduct.set(i.name, p);
  });
  const topProducts = Array.from(byProduct.entries()).sort((a, b) => b[1].value - a[1].value).slice(0, 5);

  const actions: { n: number; label: string; hint: string; href: string; icon: IconName; urgent?: boolean }[] = [
    { n: c.payments, label: 'Payments to verify', hint: c.oldestPaymentAt ? `Oldest waiting ${age(c.oldestPaymentAt)}` : '', href: '/admin/payments', icon: 'card', urgent: true },
    { n: c.refunds, label: 'Refunds owed', hint: 'A shop cancelled after payment', href: '/admin/refunds', icon: 'refund', urgent: true },
    { n: c.deliveryIssues, label: 'Delivery problems', hint: 'Payout on hold until resolved', href: '/admin/tracking?issue=1', icon: 'alert', urgent: true },
    { n: c.lateDispatch, label: 'Late to dispatch', hint: `Paid over ${c.rules.dispatchDays} days ago`, href: '/admin/tracking?late=dispatch', icon: 'clock', urgent: true },
    { n: c.payoutAccounts, label: 'Payout accounts to verify', hint: 'Call the shop before approving', href: '/admin/sellers/payout-accounts', icon: 'shield', urgent: true },
    { n: c.sellers, label: 'Sellers to approve', hint: 'Check licence and GST', href: '/admin/sellers', icon: 'store' },
    { n: c.referrals, label: 'Referred sellers to approve', hint: 'The shop has agreed', href: '/admin/sellers/referred', icon: 'store' },
    { n: c.bulk, label: 'Bulk applications', hint: 'Check licence and GSTIN', href: '/admin/bulk', icon: 'users' },
    { n: c.lateDelivery, label: `Waiting past day ${c.rules.deliveryDays}`, hint: 'Dispatched, not scanned or auto-confirmed', href: '/admin/tracking?late=delivery', icon: 'truck' },
    { n: c.unpaidOld, label: 'Unpaid for over a day', hint: 'Send a reminder', href: '/admin/payments?tab=unpaid', icon: 'bell' },
    { n: c.outbox, label: 'WhatsApp messages to send', hint: 'Open the outbox', href: '/admin/outbox', icon: 'message' },
  ];
  const open = actions.filter((a) => a.n > 0);
  const hour = new Date(Date.now() + 5.5 * 3600_000).getUTCHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="flex flex-col gap-6">
      <LiveRefresh delay={1500} tables={[{ table: 'orders' }, { table: 'sub_orders' }, { table: 'sellers' }, { table: 'refunds' }]} />
      <PageHeader
        title={`${greet}${profile.full_name ? `, ${profile.full_name.split(' ')[0]}` : ''}`}
        sub={open.length ? `${open.length} thing${open.length > 1 ? 's' : ''} need${open.length > 1 ? '' : 's'} you today.` : 'Nothing is waiting for you right now.'}
        actions={
          <Link href="/admin/payments" className="btn-primary">
            <Icon name="card" size={17} /> Verify payments
            {c.payments > 0 && <span className="num rounded-full bg-white/20 px-1.5 text-xs">{c.payments}</span>}
          </Link>
        }
      />
      {searchParams.denied && <ErrorNote msg="That page is for owners only. Ask an owner if you need access." />}

      <section>
        <h2 className="mb-3 text-[15px] font-semibold text-navy">Needs action</h2>
        {open.length ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {open.map((a) => (
              <Link
                key={a.label}
                href={a.href}
                className={`card-hover group relative flex min-h-[96px] items-center gap-3 overflow-hidden rounded-2xl border bg-white p-4 text-navy shadow-soft hover:text-navy ${
                  a.urgent ? 'border-[#F1CFCF]' : 'border-line'
                }`}
              >
                {a.urgent && <span className="absolute inset-y-0 left-0 w-1 bg-maroon" aria-hidden="true" />}
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${a.urgent ? 'bg-maroon-light text-maroon' : 'bg-[#F1EEE8] text-[#5E5447]'}`}>
                  <Icon name={a.icon} size={21} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold leading-snug">{a.label}</span>
                  {a.hint && <span className="block text-xs text-muted">{a.hint}</span>}
                </span>
                <span className={`num text-[26px] font-bold ${a.urgent ? 'text-maroon' : ''}`}>{a.n}</span>
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState title="All clear" body="New payments, approvals and late orders will show up here." />
        )}
      </section>

      <section>
        <h2 className="mb-3 text-[15px] font-semibold text-navy">Today</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard icon="file" label="Orders placed" value={String(todayOrders.data?.length ?? 0)} href="/admin/orders" />
          <StatCard icon="chart" label="Value of orders" value={inr(sum(todayOrders.data as { total: number }[] | null))} />
          <StatCard icon="check" tone="good" label="Payments confirmed" value={inr(sum(todayConfirmed.data as { total: number }[] | null))} hint={`${todayConfirmed.data?.length ?? 0} orders`} href="/admin/payments?tab=today" />
          <StatCard icon="truck" label="Parcels dispatched" value={String(todayDispatched.count ?? 0)} href="/admin/tracking" />
        </div>
      </section>

      <section className="grid gap-3 lg:grid-cols-3">
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#1B2640] to-[#2C3B5C] p-5 text-white shadow-lift">
          <p className="text-[13px] font-medium text-[#C9D2E3]">Confirmed sales this season</p>
          <p className="num mt-1 text-[32px] font-bold tracking-tight">{inr(seasonTotal)}</p>
          <p className="text-xs text-[#9AA7C2]">Since 1 April · excluding cancelled parts</p>
          <span aria-hidden="true" className="absolute -bottom-6 -right-4 text-[96px] opacity-10">✦</span>
        </div>
        <TopList title="Top shops" rows={topShops.map(([shop, v]) => ({ label: `Shop ${shop}`, value: inr(v), href: `/admin/search?q=${shop}` }))} />
        <TopList title="Top products" rows={topProducts.map(([name, v]) => ({ label: `${name} (${v.qty})`, value: inr(v.value) }))} />
      </section>
    </div>
  );
}

function TopList({ title, rows }: { title: string; rows: { label: string; value: string; href?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => Number(r.value.replace(/[^0-9]/g, ''))));
  return (
    <Panel title={title}>
      {rows.length ? (
        <ol className="flex flex-col gap-2.5 text-sm">
          {rows.map((r, i) => (
            <li key={r.label} className="flex flex-col gap-1">
              <div className="flex justify-between gap-2">
                <span className="truncate">
                  <span className="mr-1 text-muted">{i + 1}.</span>
                  {r.href ? <Link href={r.href}>{r.label}</Link> : r.label}
                </span>
                <span className="num font-semibold">{r.value}</span>
              </div>
              <span className="h-1.5 overflow-hidden rounded-full bg-[#F1EEE8]">
                <span className="block h-full rounded-full bg-gradient-to-r from-gold to-maroon" style={{ width: `${(Number(r.value.replace(/[^0-9]/g, '')) / max) * 100}%` }} />
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted">No confirmed sales yet.</p>
      )}
    </Panel>
  );
}
