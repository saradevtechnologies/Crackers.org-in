import Papa from 'papaparse';
import { getSession } from '@/lib/auth';

/** CSV downloads for the accountant. Owner only. Dates are IST calendar days, inclusive. */
export async function GET(req: Request, { params }: { params: { kind: string } }) {
  const { supabase, profile } = await getSession();
  if (profile?.role !== 'admin' || profile.admin_level !== 'owner') return new Response('Only owners can export.', { status: 403 });

  const url = new URL(req.url);
  const day = (v: string | null, fallback: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? '') ? v! : fallback);
  const fromDay = day(url.searchParams.get('from'), '2000-01-01');
  const toDay = day(url.searchParams.get('to'), new Date().toISOString().slice(0, 10));
  const from = new Date(`${fromDay}T00:00:00+05:30`).toISOString();
  const to = new Date(`${toDay}T23:59:59.999+05:30`).toISOString();
  const ist = (s: string | null) => (s ? new Date(s).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '');

  let rows: Record<string, unknown>[] = [];
  switch (params.kind) {
    case 'orders': {
      const { data } = await supabase.from('orders').select('*').gte('created_at', from).lte('created_at', to).order('created_at').limit(50000);
      rows = (data ?? []).map((o) => ({
        order_no: o.order_no,
        placed: ist(o.created_at),
        status: o.status,
        type: o.order_type,
        payment_method: o.payment_method,
        reference: o.utr ?? '',
        confirmed: ist(o.confirmed_at),
        customer: o.ship_name,
        phone: o.ship_phone,
        city: o.ship_city,
        state: o.ship_state,
        pincode: o.ship_pincode,
        buyer_shop: o.buyer_shop_name ?? '',
        buyer_gstin: o.buyer_gstin ?? '',
        total: o.total,
      }));
      break;
    }
    case 'payments': {
      const { data } = await supabase
        .from('orders')
        .select('order_no, confirmed_at, total, payment_method, utr, ship_name, order_type')
        .gte('confirmed_at', from)
        .lte('confirmed_at', to)
        .order('confirmed_at')
        .limit(50000);
      rows = (data ?? []).map((o) => ({
        confirmed: ist(o.confirmed_at),
        order_no: o.order_no,
        customer: o.ship_name,
        type: o.order_type,
        method: o.payment_method === 'bank_transfer' ? 'Bank transfer' : 'UPI',
        reference: o.utr ?? '',
        amount: o.total,
      }));
      break;
    }
    case 'invoices': {
      const { data } = await supabase.from('invoices').select('*, orders(order_no)').gte('issued_at', from).lte('issued_at', to).order('issued_at').limit(50000);
      rows = (data ?? []).map((i) => {
        const total = Number(i.total);
        const taxable = Math.round((total / 1.18) * 100) / 100;
        return {
          invoice_no: i.invoice_no,
          date: ist(i.issued_at),
          order_no: (i.orders as { order_no: string } | null)?.order_no ?? '',
          issuer: i.issuer_name,
          issuer_gstin: i.issuer_gstin ?? '',
          shop_id: i.shop_id ?? '',
          buyer: i.buyer_name,
          buyer_gstin: i.buyer_gstin ?? '',
          taxable_value: taxable,
          gst_18: Math.round((total - taxable) * 100) / 100,
          total,
        };
      });
      break;
    }
    case 'payouts': {
      const { data } = await supabase.from('payouts').select('*, sellers(shop_id, company_name)').gte('created_at', from).lte('created_at', to).order('created_at').limit(50000);
      rows = (data ?? []).map((p) => ({
        payout_no: p.payout_no,
        created: ist(p.created_at),
        shop_id: (p.sellers as { shop_id: string } | null)?.shop_id ?? '',
        shop: (p.sellers as { company_name: string } | null)?.company_name ?? '',
        sales: p.gross,
        commission: p.commission,
        paid_amount: p.net,
        status: p.status,
        utr: p.utr ?? '',
        paid_on: ist(p.paid_at),
      }));
      break;
    }
    case 'refunds': {
      const { data } = await supabase.from('refunds').select('*, orders(order_no, ship_name)').gte('created_at', from).lte('created_at', to).order('created_at').limit(50000);
      rows = (data ?? []).map((r) => ({
        created: ist(r.created_at),
        order_no: (r.orders as { order_no: string } | null)?.order_no ?? '',
        customer: (r.orders as { ship_name: string } | null)?.ship_name ?? '',
        amount: r.amount,
        reason: r.reason ?? '',
        status: r.status,
        reference: r.reference ?? '',
        refunded_on: ist(r.refunded_at),
      }));
      break;
    }
    default:
      return new Response('Unknown export.', { status: 404 });
  }

  // BOM so Excel opens ₹ and Tamil names correctly.
  const csv = '﻿' + Papa.unparse(rows.length ? rows : [{ note: 'No rows in this date range' }]);
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="crackers-${params.kind}-${fromDay}-to-${toDay}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
