import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { inr } from '@/lib/format';
import type { Invoice } from '@/lib/types';
import { PrintButton } from './PrintButton';

export const metadata = { title: 'Invoice' };

/*
 * SAMPLE INVOICE DESIGN — replace when the final format is ready.
 * Assumes prices include 18% GST (fireworks, HSN 3604). Same state → CGST 9% + SGST 9%, otherwise IGST 18%.
 * Visible to the buyer, the seller and admins (RLS on `invoices`).
 */
const GST_RATE = 18;
const HSN = '3604';

export default async function InvoicePage({ params }: { params: { id: string } }) {
  const { supabase } = await requireUser(`/invoice/${params.id}`);
  const { data } = await supabase.from('invoices').select('*, orders(order_no, ship_state)').eq('id', params.id).maybeSingle();
  if (!data) notFound();
  const inv = data as Invoice & { orders: { order_no: string; ship_state: string } };

  // Same state as crackers.org.in → CGST + SGST, otherwise IGST. Without a GSTIN yet, assume Tamil Nadu (33).
  const issuerCode = inv.issuer_gstin?.slice(0, 2) ?? '33';
  const sameState = inv.buyer_gstin
    ? inv.buyer_gstin.slice(0, 2) === issuerCode
    : issuerCode === '33' && inv.orders.ship_state.toLowerCase() === 'tamil nadu';
  const total = Number(inv.total);
  const taxable = Math.round((total / (1 + GST_RATE / 100)) * 100) / 100;
  const tax = Math.round((total - taxable) * 100) / 100;
  const half = Math.round((tax / 2) * 100) / 100;
  const issued = new Date(inv.issued_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  return (
    <div className="min-h-screen bg-[#F7F5F0] px-4 py-6 print:bg-white print:p-0">
      <div className="mx-auto mb-4 flex max-w-3xl justify-end gap-2 print:hidden">
        <PrintButton />
      </div>
      <article className="relative mx-auto max-w-3xl overflow-hidden rounded-2xl border border-line bg-white p-6 text-sm text-navy shadow-soft print:rounded-none print:border-0 print:shadow-none sm:p-10">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="-rotate-12 text-7xl font-bold uppercase tracking-widest text-maroon/5">Sample design</span>
        </div>

        <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-maroon pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-maroon">Tax invoice</p>
            <h1 className="text-2xl font-bold">{inv.issuer_name}</h1>
            {inv.issuer_address && <p className="max-w-xs text-[#4A4238]">{inv.issuer_address}</p>}
            <p className="mt-1">
              GSTIN <span className="font-mono font-semibold">{inv.issuer_gstin ?? 'to be added'}</span>
            </p>
          </div>
          <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 text-right">
            <dt className="text-muted">Invoice no.</dt>
            <dd className="font-mono font-semibold">{inv.invoice_no}</dd>
            <dt className="text-muted">Date</dt>
            <dd>{issued}</dd>
            <dt className="text-muted">Order</dt>
            <dd className="font-mono">{inv.orders.order_no}</dd>
          </dl>
        </header>

        <section className="grid gap-4 py-4 sm:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">Billed to</p>
            <p className="font-semibold">{inv.buyer_name}</p>
            <p className="text-[#4A4238]">{inv.buyer_address}</p>
            {inv.buyer_gstin && (
              <p>
                GSTIN <span className="font-mono font-semibold">{inv.buyer_gstin}</span>
              </p>
            )}
          </div>
          <div className="sm:text-right">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">Supplied from</p>
            <p className="font-semibold">{inv.shop_id ? `Shop ${inv.shop_id}` : 'Licensed Sivakasi seller'}</p>
            <p className="text-[#4A4238]">Verified, licensed manufacturer</p>
          </div>
        </section>

        <table className="w-full border-collapse">
          <thead>
            <tr className="border-y border-line bg-cream text-left">
              <th className="px-2 py-2">#</th>
              <th className="px-2 py-2">Item</th>
              <th className="px-2 py-2">HSN</th>
              <th className="px-2 py-2 text-right">Qty</th>
              <th className="px-2 py-2 text-right">Rate</th>
              <th className="px-2 py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {inv.items.map((it, i) => (
              <tr key={i} className="border-b border-line">
                <td className="px-2 py-2">{i + 1}</td>
                <td className="px-2 py-2">{it.name}</td>
                <td className="px-2 py-2">{HSN}</td>
                <td className="px-2 py-2 text-right">{it.qty}</td>
                <td className="px-2 py-2 text-right">{inr(it.price)}</td>
                <td className="px-2 py-2 text-right">{inr(Number(it.price) * it.qty)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="ml-auto mt-4 grid max-w-xs grid-cols-2 gap-y-1">
          <dt className="text-muted">Taxable value</dt>
          <dd className="text-right">{inr2(taxable)}</dd>
          {sameState ? (
            <>
              <dt className="text-muted">CGST {GST_RATE / 2}%</dt>
              <dd className="text-right">{inr2(half)}</dd>
              <dt className="text-muted">SGST {GST_RATE / 2}%</dt>
              <dd className="text-right">{inr2(tax - half)}</dd>
            </>
          ) : (
            <>
              <dt className="text-muted">IGST {GST_RATE}%</dt>
              <dd className="text-right">{inr2(tax)}</dd>
            </>
          )}
          <dt className="border-t border-navy pt-1 font-semibold">Total (incl. GST)</dt>
          <dd className="border-t border-navy pt-1 text-right text-lg font-bold">{inr2(total)}</dd>
        </dl>

        <footer className="mt-8 border-t border-line pt-3 text-xs text-muted">
          Paid in advance to {inv.issuer_name}. Goods sent by lorry parcel, freight payable on delivery. This is a computer-generated invoice.
          <br />
          Sample design: tax rate, wording and layout to be finalised.
        </footer>
      </article>
    </div>
  );
}

function inr2(n: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 }).format(n);
}
