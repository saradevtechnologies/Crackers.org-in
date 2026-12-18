import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { ORDER_STATUS, SUB_STATUS, dateTime, inr } from '@/lib/format';
import type { Order, OrderItem, SubOrder, SubOrderStatus } from '@/lib/types';
import { KV, PageHeader, Panel, Pill, type Tone } from '@/components/admin/kit';
import { CopyButton } from '@/components/admin/client';
import { ActionButton } from '@/components/ActionButton';
import { Icon } from '@/components/ui';
import { confirmDelivery, confirmPayment, regenerateLabel, rejectPayment, resolveIssue } from '../../actions';
import { createAdminClient } from '@/lib/supabase/admin';
import { DELIVERED_VIA, ISSUE_TYPES } from '@/lib/delivery-messages';
import { orderMessage } from '@/lib/order-whatsapp';
import { waLink } from '@/lib/whatsapp';
import { siteUrl } from '@/lib/bulk';
import { LiveRefresh } from '@/components/LiveRefresh';

export const metadata = { title: 'Order' };

const TONE: Record<string, Tone> = { gold: 'warn', green: 'good', blue: 'info', red: 'bad', gray: 'neutral' };
const STEPS: { key: SubOrderStatus; label: string }[] = [
  { key: 'confirmed', label: 'Paid' },
  { key: 'packed', label: 'Packed' },
  { key: 'dispatched', label: 'Dispatched' },
  { key: 'delivered', label: 'Delivered' },
];

type Sub = SubOrder & {
  order_items: OrderItem[];
  invoices: { id: string; invoice_no: string } | null;
  refunds: { status: string; amount: number; reference: string | null } | null;
};

export default async function AdminOrder({ params }: { params: { id: string } }) {
  const { supabase } = await requireAdmin();
  const { data } = await supabase.from('orders').select('*').eq('id', params.id).maybeSingle();
  if (!data) notFound();
  const o = data as Order;
  const [{ data: subs }, { data: events }] = await Promise.all([
    supabase.from('sub_orders').select('*, order_items(*), invoices(id, invoice_no), refunds(status, amount, reference)').eq('order_id', o.id).order('shop_id'),
    supabase.from('order_events').select('*').eq('order_id', o.id).order('created_at', { ascending: false }),
  ]);
  const paying = o.status === 'payment_pending' || o.status === 'payment_submitted';
  // Delivery labels (0020, admin-only function) and signed links to problem photos (private bucket).
  type LabelInfo = { handover_code: string; printed: boolean; printed_at: string | null; box_count: number; version: number; regenerated: number; token_hint: string | null } | null;
  const labelEntries = await Promise.all(
    ((subs ?? []) as Sub[]).map(async (s) => {
      const [{ data: label }, photo] = await Promise.all([
        supabase.rpc('admin_delivery_label', { p_sub_id: s.id }),
        s.issue_photo_url ? createAdminClient().storage.from('delivery-issues').createSignedUrl(s.issue_photo_url, 3600) : Promise.resolve(null),
      ]);
      return [s.id, { label: label as LabelInfo, photo: photo?.data?.signedUrl ?? null }] as const;
    }),
  );
  const delivery = new Map(labelEntries);
  const st = ORDER_STATUS[o.status];
  const { data: buyer } = await supabase.from('profiles').select('whatsapp_opt_in').eq('id', o.customer_id).maybeSingle();
  const items = ((subs ?? []) as Sub[]).filter((s) => s.status !== 'cancelled' || o.status === 'cancelled' || o.status === 'rejected').flatMap((s) => s.order_items);

  return (
    <div className="flex max-w-5xl flex-col gap-4">
      <LiveRefresh tables={[{ table: 'orders', filter: `id=eq.${params.id}` }, { table: 'sub_orders', filter: `order_id=eq.${params.id}` }, { table: 'refunds', filter: `order_id=eq.${params.id}` }]} />
      <Link href="/admin/orders" className="flex w-fit items-center gap-1 text-sm font-medium text-muted hover:text-navy">
        <Icon name="back" size={15} /> All orders
      </Link>
      <PageHeader
        title={o.order_no}
        sub={`Placed ${dateTime(o.created_at)}${o.confirmed_at ? ` · paid ${dateTime(o.confirmed_at)}` : ''}`}
        actions={
          <>
            {buyer?.whatsapp_opt_in === false ? (
              <Pill tone="neutral">No WhatsApp: customer&apos;s choice</Pill>
            ) : (
              <a href={waLink(o.ship_phone, `Hi ${o.ship_name},\n\n${orderMessage(o, st.label, items, siteUrl())}`)} target="_blank" rel="noreferrer" className="btn-green">
                💬 Send details on WhatsApp
              </a>
            )}
            {o.order_type === 'bulk' && <Pill tone="info">Bulk order</Pill>}
            <Pill tone={TONE[st.tone]}>{st.label}</Pill>
          </>
        }
        summary={[
          { label: 'Total', value: inr(o.total) },
          { label: 'Shops', value: String(subs?.length ?? 0) },
          { label: 'Payment', value: o.payment_method === 'bank_transfer' ? 'Bank transfer' : 'UPI' },
        ]}
      />

      {paying && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#F1DDA8] bg-[#FFF9EC] p-3">
          <p className="flex-1 text-sm font-medium text-[#7A5410]">
            {o.status === 'payment_submitted' ? 'The customer says they paid. Check your bank, then confirm.' : 'Waiting for the customer to pay.'}
          </p>
          <ActionButton
            action={rejectPayment.bind(null, o.id)}
            label="Reject"
            className="btn-ghost"
            confirm={`Reject payment for ${o.order_no}?`}
            askReason="Reason for the customer"
            reasons={['Amount does not match', 'UTR not found in bank statement', 'Screenshot unclear']}
            danger
            done="Payment rejected. The customer was told why."
          />
          <ActionButton
            action={confirmPayment.bind(null, o.id)}
            label={`Confirm ${inr(o.total)}`}
            className="btn-green"
            confirm={`Confirm ${inr(o.total)} received?`}
            confirmBody={<p>The shops start packing and the customer gets the invoice on WhatsApp. This can&apos;t be undone.</p>}
            confirmLabel="Confirm payment"
            done={`${o.order_no} confirmed · invoice sent`}
          />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          {((subs ?? []) as Sub[]).map((s) => {
            const idx = STEPS.findIndex((x) => x.key === s.status);
            return (
              <Panel
                key={s.id}
                title={
                  <span className="flex items-center gap-2">
                    <Icon name="store" size={17} /> Shop {s.shop_id}
                  </span>
                }
                action={<Pill tone={TONE[SUB_STATUS[s.status].tone]}>{SUB_STATUS[s.status].label}</Pill>}
              >
                {s.status !== 'cancelled' && s.status !== 'awaiting_payment' && (
                  <ol className="mb-4 grid grid-cols-4 gap-1" aria-label="Progress">
                    {STEPS.map((step, i) => (
                      <li key={step.key} className="flex flex-col gap-1">
                        <span className={`h-1.5 rounded-full ${i <= idx ? 'bg-[#2E8B57]' : 'bg-[#EFEBE4]'}`} />
                        <span className={`text-[11px] font-semibold ${i <= idx ? 'text-[#1D5A37]' : 'text-muted'}`}>{step.label}</span>
                      </li>
                    ))}
                  </ol>
                )}
                <ul className="flex flex-col divide-y divide-[#F0E9DC] text-sm">
                  {s.order_items.map((it) => (
                    <li key={it.id} className="flex justify-between gap-3 py-1.5">
                      <span>
                        {it.name} <span className="text-muted">× {it.qty}</span>
                      </span>
                      <span className="num">{inr(it.price * it.qty)}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-2 flex justify-between border-t border-dashed border-line pt-2 text-sm">
                  <span className="text-muted">Subtotal · commission {s.commission_percent}%</span>
                  <span className="num font-semibold">{inr(s.subtotal)}</span>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                  {s.transport_name && (
                    <span className="flex items-center gap-1.5 rounded-lg bg-[#F7F5F0] px-2.5 py-1.5">
                      <Icon name="truck" size={15} /> {s.transport_name} · LR <span className="ref font-semibold">{s.lr_number}</span>
                      {s.lr_photo_url && (
                        <a href={s.lr_photo_url} target="_blank" rel="noreferrer" className="ml-1 font-medium">
                          photo
                        </a>
                      )}
                    </span>
                  )}
                  {s.status === 'delivered' && s.delivered_via && (
                    <span className="rounded-full bg-[#E9F5EE] px-2 py-0.5 text-[11px] font-semibold text-[#1D5A37]">{DELIVERED_VIA[s.delivered_via].en}</span>
                  )}
                  {s.status === 'dispatched' && (
                    <ActionButton
                      action={confirmDelivery.bind(null, s.id)}
                      label="Confirm delivery"
                      className="btn-ghost min-h-[36px] text-xs"
                      confirm="Confirm this parcel is delivered?"
                      askReason="How did you check?"
                      reasons={['Customer confirmed on call', 'Lorry office confirmed pickup', 'Legacy OTP order']}
                      done="Confirmed. The customer and shop were told."
                    />
                  )}
                  {s.invoices && (
                    <a href={`/invoice/${s.invoices.id}`} target="_blank" rel="noreferrer" className="btn-ghost min-h-[36px] text-xs">
                      🧾 {s.invoices.invoice_no}
                    </a>
                  )}
                </div>
                {delivery.get(s.id)?.label && ['confirmed', 'packed', 'dispatched'].includes(s.status) && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F7F5F0] px-3 py-2 text-sm">
                    <span>
                      Handover code <span className="num font-bold tracking-[0.25em]">{delivery.get(s.id)!.label!.handover_code}</span>
                      <span className="text-muted">
                        {' · '}
                        {delivery.get(s.id)!.label!.printed ? `label printed (${delivery.get(s.id)!.label!.box_count} box${delivery.get(s.id)!.label!.box_count === 1 ? '' : 'es'})` : 'label not printed yet'}
                        {delivery.get(s.id)!.label!.version > 1 ? ` · version ${delivery.get(s.id)!.label!.version}` : ''}
                        {delivery.get(s.id)!.label!.token_hint ? ` · token ${delivery.get(s.id)!.label!.token_hint}…` : ''}
                      </span>
                    </span>
                    <span className="flex gap-2">
                      <ActionButton
                        action={regenerateLabel.bind(null, s.id, false)}
                        label="New QR"
                        className="btn-ghost min-h-[36px] text-xs"
                        confirm="Make a new QR for this parcel?"
                        confirmBody={<p>The old label stops working. The shop gets a WhatsApp to print the new one. The handover code stays the same.</p>}
                        done="New QR made. The shop was told to reprint."
                      />
                      <ActionButton
                        action={regenerateLabel.bind(null, s.id, true)}
                        label="New QR + code"
                        className="btn-ghost min-h-[36px] text-xs"
                        confirm="Make a new QR and a new handover code?"
                        confirmBody={<p>Use this if the code leaked. The old label stops working and the shop must write the new code on the LR.</p>}
                        danger
                        done="New QR and code made. The shop was told."
                      />
                    </span>
                  </div>
                )}
                {s.issue_status !== 'none' && (
                  <div className={`mt-3 flex flex-col gap-1.5 rounded-lg px-3 py-2 text-sm ${s.issue_status === 'open' ? 'bg-[#FCEBEB] text-[#8A1717]' : 'bg-[#F1EEE8] text-[#5E5447]'}`}>
                    <p className="font-semibold">
                      {s.issue_status === 'open' ? 'Problem reported' : 'Problem resolved'}: {s.issue_type ? ISSUE_TYPES[s.issue_type].en : ''}
                      {s.issue_reported_at && <span className="font-normal"> · {dateTime(s.issue_reported_at)}</span>}
                    </p>
                    {s.issue_note && <p>{s.issue_note}</p>}
                    {delivery.get(s.id)?.photo && (
                      <a href={delivery.get(s.id)!.photo!} target="_blank" rel="noreferrer" className="w-fit font-medium">
                        View photo
                      </a>
                    )}
                    {s.issue_resolution && <p>Resolution: {s.issue_resolution}</p>}
                    {s.issue_status === 'open' && (
                      <ActionButton
                        action={resolveIssue.bind(null, s.id)}
                        label="Resolve problem"
                        className="btn-ghost min-h-[36px] w-fit text-xs"
                        confirm="Mark this problem resolved?"
                        askReason="How was it resolved?"
                        reasons={['Shop sent the missing items', 'Refund given', 'Customer confirmed all fine']}
                        done="Resolved. The payout hold is released."
                      />
                    )}
                  </div>
                )}
                {s.cancel_reason && (
                  <p className="mt-3 rounded-lg bg-[#FCEBEB] px-3 py-2 text-sm text-[#8A1717]">
                    Cancelled: {s.cancel_reason}
                    {s.refunds ? (s.refunds.status === 'refunded' ? ` · refunded (ref ${s.refunds.reference})` : ' · refund owed') : ''}
                  </p>
                )}
              </Panel>
            );
          })}
        </div>

        <div className="flex flex-col gap-4">
          <Panel title="Customer">
            <KV
              rows={[
                ['Name', o.order_type === 'bulk' && o.buyer_shop_name ? `${o.buyer_shop_name} (${o.ship_name})` : o.ship_name],
                [
                  'Phone',
                  <a key="p" href={`tel:${o.ship_phone}`} className="num">
                    {o.ship_phone}
                  </a>,
                ],
                ['Deliver to', `${o.ship_address}, ${o.ship_city}, ${o.ship_state} ${o.ship_pincode}`],
                ...(o.buyer_gstin ? [['GSTIN', <span key="g" className="ref">{o.buyer_gstin}</span>] as [string, React.ReactNode]] : []),
              ]}
            />
          </Panel>
          <Panel title="Payment">
            <KV
              rows={[
                ['Method', o.payment_method === 'bank_transfer' ? 'Bank transfer' : 'UPI'],
                [
                  o.payment_method === 'bank_transfer' ? 'Bank reference' : 'UTR',
                  o.utr ? (
                    <span key="u" className="flex flex-wrap items-center gap-2">
                      <span className="ref">{o.utr.replace(/(.{4})(?=.)/g, '$1 ')}</span>
                      <CopyButton value={o.utr} />
                    </span>
                  ) : (
                    '—'
                  ),
                ],
                ['Submitted', o.payment_submitted_at ? dateTime(o.payment_submitted_at) : '—'],
                ...(o.admin_note ? [['Note', o.admin_note] as [string, React.ReactNode]] : []),
              ]}
            />
          </Panel>
          <Panel title="Timeline">
            <ol className="relative flex flex-col gap-3 border-l-2 border-[#EFEBE4] pl-4 text-sm">
              {(events ?? []).map((e) => (
                <li key={e.id} className="relative">
                  <span className="absolute -left-[23px] top-1 h-3 w-3 rounded-full border-2 border-white bg-gold shadow" aria-hidden="true" />
                  <p className="font-medium capitalize text-navy">{e.status.replace(/_/g, ' ')}</p>
                  <p className="text-xs text-muted">
                    {dateTime(e.created_at)}
                    {e.note ? ` · ${e.note}` : ''}
                  </p>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      </div>
    </div>
  );
}
