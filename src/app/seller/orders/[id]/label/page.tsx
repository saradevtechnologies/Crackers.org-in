import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireSeller } from '@/lib/auth';
import { sellerLabel } from '@/lib/delivery';
import { LABEL_TEXT, fill } from '@/lib/delivery-messages';
import { ErrorNote } from '@/components/ui';
import { PrintButton } from './PrintButton';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Parcel label' };

type Size = 'a6' | 'thermal';

/**
 * Print-ready parcel labels: one per box. QR + order number + shop ID + "Box i of N" + scan line (EN/TA/HI).
 * The handover code is NOT on the label: the seller writes it on the LR for the lorry office.
 */
export default async function LabelPage({ params, searchParams }: { params: { id: string }; searchParams: { boxes?: string; size?: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) notFound();
  const { supabase } = await requireSeller();
  const size: Size = searchParams.size === 'thermal' ? 'thermal' : 'a6';
  const asked = Number(searchParams.boxes);
  const boxes = Number.isInteger(asked) && asked >= 1 && asked <= 99 ? asked : null;
  const r = await sellerLabel(supabase, params.id, boxes);
  if ('error' in r) {
    return (
      <div className="mx-auto max-w-lg">
        <ErrorNote msg={r.error ?? 'Label not available.'} />
        <Link href="/seller/orders" className="mt-3 inline-block text-sm">
          ← Back to orders
        </Link>
      </div>
    );
  }
  const { label, svg } = r;
  const n = label.box_count;

  return (
    <div className="flex flex-col gap-4">
      {/* Only the labels print: everything else on the page (and the panel around it) is hidden. */}
      <style>{`
        @page { size: ${size === 'a6' ? 'A4' : '100mm 150mm'}; margin: ${size === 'a6' ? '0' : '0'}; }
        @media print {
          body * { visibility: hidden !important; }
          #labels, #labels * { visibility: visible !important; }
          #labels { position: absolute; left: 0; top: 0; width: 100%; }
          .no-print { display: none !important; }
        }
      `}</style>

      <div className="no-print flex flex-col gap-3 rounded-2xl border border-line bg-white p-4 shadow-soft">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold">Parcel label · {label.order_no}</h1>
            <p className="text-sm text-muted">
              Shop {label.shop_id} · {label.ship_name}, {label.ship_city} {label.ship_pincode}
            </p>
          </div>
          <Link href="/seller/orders" className="btn-ghost min-h-[40px] text-sm">
            ← Orders
          </Link>
        </div>
        <form className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm font-medium">
            Number of boxes
            <input name="boxes" type="number" min={1} max={99} defaultValue={n} className="input h-11 w-28" />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Label size
            <select name="size" defaultValue={size} className="input h-11 w-56">
              <option value="a6">A6 · 4 on an A4 sheet</option>
              <option value="thermal">100 × 150 mm thermal</option>
            </select>
          </label>
          <button className="btn-ghost min-h-[44px]">Update</button>
          <PrintButton />
        </form>
        <div className="rounded-xl bg-cream p-3 text-sm">
          <p className="font-semibold">Stick one label on every box. On the LR, write:</p>
          <ul className="mt-1 list-disc pl-5">
            <li>
              Customer: <span className="font-medium">{label.ship_name}</span>, mobile <span className="font-mono">{label.ship_phone_masked}</span>
            </li>
            <li>
              Handover code: <span className="num text-lg font-bold tracking-[0.3em]">{label.handover_code}</span>{' '}
              <span className="text-muted">(not on the label; don&apos;t share it with anyone else)</span>
            </li>
          </ul>
        </div>
      </div>

      <div
        id="labels"
        className={size === 'a6' ? 'grid grid-cols-1 gap-3 sm:grid-cols-2 print:grid-cols-2 print:gap-0' : 'flex flex-col items-center gap-3 print:gap-0'}
      >
        {Array.from({ length: n }, (_, i) => (
          <article
            key={i}
            className="flex flex-col items-center justify-between border border-dashed border-[#BFB6A8] bg-white p-4 text-center text-black print:border-[#999]"
            style={
              size === 'a6'
                ? { width: '105mm', height: '148mm', breakInside: 'avoid', boxSizing: 'border-box' }
                : { width: '100mm', height: '150mm', breakAfter: 'page', boxSizing: 'border-box' }
            }
          >
            <p className="text-sm font-bold tracking-wide">crackers.org.in</p>
            <div className="w-[70%]" dangerouslySetInnerHTML={{ __html: svg }} />
            <div className="flex flex-col gap-0.5">
              <p className="text-lg font-bold">{label.order_no}</p>
              <p className="text-sm">Shop {label.shop_id}</p>
              <p className="text-base font-semibold">
                {fill(LABEL_TEXT.box.en, { i: i + 1, n })} · {fill(LABEL_TEXT.box.ta, { i: i + 1, n })} · {fill(LABEL_TEXT.box.hi, { i: i + 1, n })}
              </p>
            </div>
            <div className="flex flex-col gap-0.5 text-[11px] leading-snug">
              <p className="font-semibold">{LABEL_TEXT.scan.en}</p>
              <p>{LABEL_TEXT.scan.ta}</p>
              <p>{LABEL_TEXT.scan.hi}</p>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
