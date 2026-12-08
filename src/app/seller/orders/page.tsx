import Link from 'next/link';
import { requireSeller } from '@/lib/auth';
import { SUB_STATUS, dateTime, inr } from '@/lib/format';
import type { OrderItem, SubOrder, SubOrderStatus } from '@/lib/types';
import { Badge, Empty, PageTitle } from '@/components/ui';
import { SellerOrderActions } from './SellerOrderActions';
import { DELIVERED_VIA, ISSUE_TYPES } from '@/lib/delivery-messages';
import { FilterChips, NoMatches, Pager, SearchBox, cleanSearch, listHref, pageOf, rangeOf } from '@/components/ListControls';

const PERIODS: { key: string; label: string; days: number }[] = [
  { key: '7d', label: 'Last 7 days', days: 7 },
  { key: '30d', label: 'Last 30 days', days: 30 },
  { key: '90d', label: 'Last 90 days', days: 90 },
];

const TABS: { key: string; label: string; statuses: SubOrderStatus[] }[] = [
  { key: 'todo', label: 'To pack and dispatch', statuses: ['confirmed', 'packed'] },
  { key: 'dispatched', label: 'Dispatched', statuses: ['dispatched'] },
  { key: 'done', label: 'Delivered', statuses: ['delivered'] },
  { key: 'cancelled', label: 'Cancelled', statuses: ['cancelled'] },
];

export default async function SellerOrders({ searchParams }: { searchParams: { tab?: string; q?: string; type?: string; period?: string; page?: string } }) {
  const { supabase } = await requireSeller();
  const tab = TABS.find((t) => t.key === searchParams.tab) ?? TABS[0];
  const q = cleanSearch(searchParams.q);
  const type = searchParams.type === 'bulk' || searchParams.type === 'retail' ? searchParams.type : null;
  const period = PERIODS.find((x) => x.key === searchParams.period) ?? null;
  const page = pageOf(searchParams.page);
  const since = period ? new Date(Date.now() - period.days * 86400_000).toISOString() : null;

  // Search and filters apply to the list and to every tab's count.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const filtered = (query: any) => {
    let x = query;
    if (q) x = x.or(`ship_name.ilike.%${q}%,ship_city.ilike.%${q}%,ship_pincode.ilike.%${q}%,lr_number.ilike.%${q}%,shop_id.ilike.%${q}%`);
    if (type) x = x.eq('order_type', type);
    if (since) x = x.gte('created_at', since);
    return x;
  };
  const [{ data, count }, ...counts] = await Promise.all([
    filtered(supabase.from('sub_orders').select('*, order_items(*), invoices(id, invoice_no)', { count: 'exact' }))
      .in('status', tab.statuses)
      .order('created_at', { ascending: tab.key === 'todo' })
      .range(...rangeOf(page)),
    ...TABS.map((t) => filtered(supabase.from('sub_orders').select('id', { count: 'exact', head: true })).in('status', t.statuses)),
  ]);
  const subs = (data ?? []) as (SubOrder & { order_items: OrderItem[]; invoices: { id: string; invoice_no: string } | null })[];
  const total = count ?? 0;
  // Handover codes for open parts (0020), through a function that checks the shop owns them.
  const openIds = subs.filter((s) => ['confirmed', 'packed', 'dispatched'].includes(s.status)).map((s) => s.id);
  const { data: codeRows } = openIds.length ? await supabase.rpc('seller_handover_codes', { p_sub_ids: openIds }) : { data: [] };
  const codeOf = new Map(((codeRows ?? []) as { sub_order_id: string; handover_code: string; printed_at: string | null }[]).map((r) => [r.sub_order_id, r]));
  const cur = { tab: tab.key, q: q || null, type, period: period?.key ?? null };
  const href = (patch: Record<string, string | null>) => listHref('/seller/orders', cur, patch);
  const isFiltered = !!(q || type || period);

  return (
    <div>
      <PageTitle title="Orders" sub="Only paid and verified orders appear here." />
      <div className="mb-3 flex gap-2 overflow-x-auto pb-1" role="tablist">
        {TABS.map((t, i) => {
          const n = counts[i].count ?? 0;
          const on = t.key === tab.key;
          return (
            <Link
              key={t.key}
              href={href({ tab: t.key })}
              role="tab"
              aria-selected={on}
              className={`flex items-center gap-2 whitespace-nowrap rounded-full border px-3 py-1.5 text-sm ${
                on ? 'border-navy bg-navy text-white hover:text-white' : 'border-line bg-white text-navy hover:text-navy'
              }`}
            >
              {t.label}
              <span className={`num min-w-[1.5rem] rounded-full px-1.5 text-center text-xs font-semibold ${on ? 'bg-white/20' : 'bg-cream text-muted'}`}>{n}</span>
            </Link>
          );
        })}
      </div>
      <div className="mb-4 flex flex-col gap-3">
        <SearchBox q={q} placeholder="Customer name, city, PIN code or LR number" keep={{ tab: tab.key, type, period: period?.key }} />
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <FilterChips
            label="Type"
            items={[
              { href: href({ type: null }), label: 'All', active: !type },
              { href: href({ type: 'retail' }), label: 'Retail', active: type === 'retail' },
              { href: href({ type: 'bulk' }), label: 'Bulk', active: type === 'bulk' },
            ]}
          />
          <FilterChips
            label="Placed"
            items={[{ href: href({ period: null }), label: 'Any time', active: !period }, ...PERIODS.map((x) => ({ href: href({ period: x.key }), label: x.label, active: period?.key === x.key }))]}
          />
        </div>
        <p className="text-sm text-muted">
          <span className="num font-semibold text-navy">{total}</span> {tab.label.toLowerCase()} order{total === 1 ? '' : 's'}
          {isFiltered && ' matching your filters'}
        </p>
      </div>
      {subs.length ? (
        <>
        <div className="grid gap-4 xl:grid-cols-2">
          {subs.map((s) => (
            <section key={s.id} className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">
                    {s.order_type === 'bulk' && (
                      <span className="mr-1.5 rounded bg-[#E8EEF8] px-1.5 py-0.5 align-middle text-[11px] font-semibold text-[#1E3A6B]">BULK</span>
                    )}
                    {s.ship_name} · {s.ship_city} {s.ship_pincode}
                  </p>
                  {s.order_type === 'bulk' && (
                    <p className="text-xs">
                      {s.buyer_shop_name} · GSTIN <span className="font-mono font-medium">{s.buyer_gstin}</span>{' '}
                      <span className="text-muted">(for your GST invoice)</span>
                    </p>
                  )}
                  <p className="text-xs text-muted">
                    Phone {s.ship_phone_masked} · {dateTime(s.created_at)}
                  </p>
                </div>
                <Badge tone={SUB_STATUS[s.status].tone}>{SUB_STATUS[s.status].label}</Badge>
              </div>
              <ul className="flex flex-col gap-1 text-sm">
                {s.order_items.map((it) => (
                  <li key={it.id} className="flex justify-between gap-3">
                    <span>
                      {it.name} <span className="font-medium">× {it.qty}</span>
                    </span>
                    <span>{inr(it.price * it.qty)}</span>
                  </li>
                ))}
              </ul>
              <div className="flex justify-between border-t border-dashed border-line pt-2 text-sm">
                <span>Total</span>
                <span className="font-semibold">{inr(s.subtotal)}</span>
              </div>
              {s.transport_name && (
                <p className="text-sm text-[#4A4238]">
                  {s.transport_name} · LR {s.lr_number}
                </p>
              )}
              {s.cancel_reason && <p className="text-sm text-maroon">{s.cancel_reason}</p>}
              {s.issue_status === 'open' && (
                <p className="rounded-lg bg-[#FCEBEB] px-3 py-2 text-sm text-[#8A1717]">
                  Customer reported a problem: {s.issue_type ? ISSUE_TYPES[s.issue_type].en : 'problem'}
                  {s.issue_note ? ` · ${s.issue_note}` : ''}. Payout for this order is on hold until our team reviews it.
                </p>
              )}
              {s.status === 'delivered' && s.delivered_via && <p className="text-xs text-muted">Delivered · {DELIVERED_VIA[s.delivered_via].en}</p>}
              {s.invoices && (
                <a href={`/invoice/${s.invoices.id}`} target="_blank" rel="noreferrer" className="text-sm font-medium">
                  🧾 Invoice {s.invoices.invoice_no}
                </a>
              )}
              <SellerOrderActions
                id={s.id}
                status={s.status}
                supportPhone={process.env.NEXT_PUBLIC_SUPPORT_PHONE ?? ''}
                code={codeOf.get(s.id)?.handover_code ?? null}
                printed={!!codeOf.get(s.id)?.printed_at}
                customer={`${s.ship_name}, ${s.ship_phone_masked}`}
              />
            </section>
          ))}
        </div>
        <Pager page={page} total={total} href={(n) => href({ page: String(n) })} />
        </>
      ) : isFiltered ? (
        <NoMatches filtered clearHref={href({ q: null, type: null, period: null })} empty="" />
      ) : (
        <Empty title="Nothing here right now" body="New orders appear after the customer's payment is verified." />
      )}
    </div>
  );
}
