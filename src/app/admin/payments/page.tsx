import { requireAdmin } from '@/lib/auth';
import { age } from '@/lib/admin-data';
import { inr } from '@/lib/format';
import { Chips, PageHeader, Tabs } from '@/components/admin/kit';
import { PaymentsInbox, type PayRow } from './PaymentsInbox';
import { cleanSearch, NoMatches, pageOf, Pager, PER_PAGE, rangeOf, SearchBox } from '@/components/ListControls';

export const metadata = { title: 'Payments' };

type TabKey = 'verify' | 'unpaid' | 'today';
const STATUS: Record<TabKey, string> = { verify: 'payment_submitted', unpaid: 'payment_pending', today: 'confirmed' };

function todayStartIST() {
  const ist = new Date(Date.now() + 5.5 * 3600_000);
  ist.setUTCHours(0, 0, 0, 0);
  return new Date(ist.getTime() - 5.5 * 3600_000).toISOString();
}

export default async function AdminPayments({ searchParams }: { searchParams: { tab?: string; method?: string; q?: string; page?: string } }) {
  const { supabase } = await requireAdmin();
  const tab: TabKey = searchParams.tab === 'unpaid' ? 'unpaid' : searchParams.tab === 'today' ? 'today' : 'verify';
  const method = searchParams.method === 'upi' || searchParams.method === 'bank_transfer' ? searchParams.method : null;
  const today = todayStartIST();
  const head = { count: 'exact' as const, head: true };

  let q = supabase
    .from('orders')
    .select('id, order_no, total, status, payment_method, utr, proof_path, ship_name, ship_phone, ship_city, ship_state, order_type, buyer_shop_name, buyer_gstin, created_at, payment_submitted_at, confirmed_at, sub_orders(shop_id, subtotal)', { count: 'exact' });
  const search = cleanSearch(searchParams.q);
  const page = pageOf(searchParams.page);
  if (search) q = q.or(`order_no.ilike.%${search}%,ship_name.ilike.%${search}%,ship_phone.ilike.%${search}%,utr.ilike.%${search}%,buyer_shop_name.ilike.%${search}%`);
  if (tab === 'today') q = q.in('status', ['confirmed', 'completed']).gte('confirmed_at', today).order('confirmed_at', { ascending: false });
  else if (tab === 'unpaid') q = q.eq('status', 'payment_pending').order('created_at', { ascending: true });
  else q = q.eq('status', STATUS.verify).order('payment_submitted_at', { ascending: true, nullsFirst: false });
  if (method) q = q.eq('payment_method', method);

  const [{ data, count: found }, verifyCount, unpaidCount, todayCount] = await Promise.all([
    q.range(...rangeOf(page, PER_PAGE * 2)),
    supabase.from('orders').select('id', head).eq('status', 'payment_submitted'),
    supabase.from('orders').select('id', head).eq('status', 'payment_pending'),
    supabase.from('orders').select('id', head).in('status', ['confirmed', 'completed']).gte('confirmed_at', today),
  ]);
  type Raw = Omit<PayRow, 'shops' | 'hasProof' | 'dupOf'> & { proof_path: string | null; sub_orders: { shop_id: string; subtotal: number }[] };
  const raw = (data ?? []) as unknown as Raw[];

  // The same reference on more than one order is a warning sign (re-used screenshot, typo or fraud).
  const refs = raw.map((o) => o.utr).filter((u): u is string => !!u);
  const { data: same } = refs.length ? await supabase.from('orders').select('order_no, utr').in('utr', refs) : { data: [] };
  const byRef = new Map<string, string[]>();
  (same ?? []).forEach((r) => byRef.set(r.utr as string, [...(byRef.get(r.utr as string) ?? []), r.order_no as string]));

  const rows: PayRow[] = raw.map(({ proof_path, sub_orders, ...o }) => ({
    ...o,
    total: Number(o.total),
    hasProof: !!proof_path,
    shops: (sub_orders ?? []).map((s) => ({ shop_id: s.shop_id, subtotal: Number(s.subtotal) })),
    dupOf: o.utr ? (byRef.get(o.utr) ?? []).filter((n) => n !== o.order_no) : [],
  }));

  const total = rows.reduce((t, r) => t + r.total, 0);
  const oldest = tab === 'verify' ? rows[0]?.payment_submitted_at : tab === 'unpaid' ? rows[0]?.created_at : null;
  const href = (patch: { tab?: string | null; method?: string | null; q?: string | null; page?: number }) => {
    const p = new URLSearchParams();
    const t = patch.tab !== undefined ? patch.tab : tab === 'verify' ? null : tab;
    const m = patch.method !== undefined ? patch.method : method;
    const s = patch.q !== undefined ? patch.q : search;
    if (t) p.set('tab', t);
    if (m) p.set('method', m);
    if (s) p.set('q', s);
    if (patch.page && patch.page > 1) p.set('page', String(patch.page));
    return `/admin/payments${p.size ? `?${p}` : ''}`;
  };

  return (
    <div className="flex flex-col">
      <PageHeader
        title="Payments"
        icon="card"
        sub={
          tab === 'verify'
            ? 'Match each amount and reference with your bank statement, then confirm. Confirming sends the order to the shops and the invoice to the customer.'
            : tab === 'unpaid'
              ? 'Orders placed but not paid yet. Send a reminder, or confirm if the money arrived another way.'
              : 'Payments confirmed today.'
        }
        summary={[
          { label: tab === 'verify' ? 'To verify' : tab === 'unpaid' ? 'Not paid' : 'Confirmed today', value: found ?? rows.length, tone: tab === 'verify' && rows.length ? 'brand' : 'neutral' },
          { label: 'Amount', value: inr(total) },
          ...(oldest ? [{ label: 'Oldest waiting', value: age(oldest), tone: (Date.now() - new Date(oldest).getTime() > 6 * 3600_000 ? 'bad' : 'warn') as 'bad' | 'warn' }] : []),
        ]}
      />
      <div className="flex flex-wrap items-start justify-between gap-x-4">
        <Tabs
          items={[
            { href: href({ tab: null }), label: 'To verify', count: verifyCount.count ?? 0, active: tab === 'verify' },
            { href: href({ tab: 'unpaid' }), label: 'Not paid yet', count: unpaidCount.count ?? 0, active: tab === 'unpaid' },
            { href: href({ tab: 'today' }), label: 'Confirmed today', count: todayCount.count ?? 0, active: tab === 'today' },
          ]}
        />
        <div className="mb-4">
          <Chips
            label="Method"
            items={[
              { href: href({ method: null }), label: 'All', active: !method },
              { href: href({ method: 'upi' }), label: 'UPI', active: method === 'upi' },
              { href: href({ method: 'bank_transfer' }), label: 'Bank transfer', active: method === 'bank_transfer' },
            ]}
          />
        </div>
      </div>
      <div className="mb-4">
        <SearchBox q={search} placeholder="Order no., customer, phone, UTR / ref or shop name" keep={{ tab: tab === 'verify' ? null : tab, method }} />
      </div>
      {search && !rows.length ? (
        <NoMatches filtered clearHref={href({ q: null })} empty="" />
      ) : (
        <PaymentsInbox key={`${tab}-${method ?? 'all'}-${search}-${page}`} rows={rows} tab={tab} />
      )}
      <Pager page={page} total={found ?? 0} per={PER_PAGE * 2} href={(n) => href({ page: n })} />
    </div>
  );
}
