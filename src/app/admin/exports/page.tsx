import { PageHeader } from '@/components/admin/kit';
import { requireOwner } from '@/lib/auth';


export const metadata = { title: 'CSV exports' };

const KINDS = [
  { kind: 'orders', title: 'Orders', body: 'Every order with customer, place, type, payment method, reference and total.' },
  { kind: 'payments', title: 'Payments received', body: 'Confirmed payments by confirmation date: amount, method and UTR / bank reference.' },
  { kind: 'invoices', title: 'Invoices', body: 'Invoice number, shop, GSTINs, taxable value and GST, for GST filing.' },
  { kind: 'payouts', title: 'Seller payouts', body: 'Each payout with sales, commission, amount paid and UTR.' },
  { kind: 'refunds', title: 'Refunds', body: 'Refunds owed and done, with references.' },
];

function monthStart() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
}

export default async function Exports() {
  const { supabase } = await requireOwner();
  const { data: shops } = await supabase.from('sellers').select('id, shop_id, company_name').order('shop_id');
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <PageHeader icon="download" title="CSV exports" sub="For your accountant. Opens in Excel or Google Sheets. Dates are inclusive. Pick a shop to export only that shop's rows." />
      {KINDS.map((k) => (
        <form key={k.kind} action={`/admin/exports/${k.kind}`} className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5 shadow-soft sm:flex-row sm:items-end">
          <div className="flex-1">
            <p className="font-semibold">{k.title}</p>
            <p className="text-sm text-muted">{k.body}</p>
          </div>
          <label className="flex flex-col gap-1 text-sm">
            Shop
            <select name="shop" defaultValue="" className="input h-11 sm:max-w-[12rem]">
              <option value="">All shops</option>
              {(shops ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shop_id} · {s.company_name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            From
            <input type="date" name="from" defaultValue={monthStart()} className="input h-11" required />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            To
            <input type="date" name="to" defaultValue={today} className="input h-11" required />
          </label>
          <button className="btn-primary min-h-[44px]">Download CSV</button>
        </form>
      ))}
    </div>
  );
}
