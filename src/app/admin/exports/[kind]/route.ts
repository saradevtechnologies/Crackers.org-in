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
  // Optional shop filter: a seller id from the shop picker.
  const shopParam = url.searchParams.get('shop') ?? '';
  const shop = /^[0-9a-f-]{36}$/.test(shopParam) ? shopParam : null;
  let shopTag = '';
  if (shop) {
    const { data: s } = await supabase.from('sellers').select('shop_id').eq('id', shop).maybeSingle();
    if (!s) return new Response('Unknown shop.', { status: 404 });
    shopTag = `-shop-${String(s.shop_id).replace(/[^\w-]/g, '')}`;
  }
  const ist = (s: string | null) => (s ? new Date(s).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '');

  let rows: Record<string, unknown>[] = [];
  switch (params.kind) {
    case 'orders': {
      let q = supabase
        .from('orders')
        .select(shop ? '*, sub_orders!inner(seller_id, shop_id, subtotal, status)' : '*')
        .gte('created_at', from)
        .lte('created_at', to)
        .order('created_at')
        .limit(50000);
      if (shop) q = q.eq('sub_orders.seller_id', shop);
      const { data } = await q;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      rows = ((data ?? []) as any[]).map((o) => ({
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
        ...(shop ? { shop_id: o.sub_orders?.[0]?.shop_id ?? '', shop_part: o.sub_orders?.[0]?.subtotal ?? '', shop_status: o.sub_orders?.[0]?.status ?? '' } : {}),
      }));
      break;
    }
    case 'payments': {
      let q = supabase
        .from('orders')
        .select(
          shop
            ? 'order_no, confirmed_at, total, payment_method, utr, ship_name, order_type, sub_orders!inner(seller_id, shop_id, subtotal)'
            : 'order_no, confirmed_at, total, payment_method, utr, ship_name, order_type',
        )
        .gte('confirmed_at', from)
        .lte('confirmed_at', to)
        .order('confirmed_at')
        .limit(50000);
      if (shop) q = q.eq('sub_orders.seller_id', shop);
      const { data } = await q;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      rows = ((data ?? []) as any[]).map((o) => ({
        confirmed: ist(o.confirmed_at),
        order_no: o.order_no,
        customer: o.ship_name,
        type: o.order_type,
        method: o.payment_method === 'bank_transfer' ? 'Bank transfer' : 'UPI',
        reference: o.utr ?? '',
        amount: o.total,
        ...(shop ? { shop_id: o.sub_orders?.[0]?.shop_id ?? '', shop_part: o.sub_orders?.[0]?.subtotal ?? '' } : {}),
      }));
      break;
    }
    case 'invoices': {
      let q = supabase.from('invoices').select('*, orders(order_no)').gte('issued_at', from).lte('issued_at', to).order('issued_at').limit(50000);
      if (shop) q = q.eq('seller_id', shop);
      const { data } = await q;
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
      let q = supabase.from('payouts').select('*, sellers(shop_id, company_name)').gte('created_at', from).lte('created_at', to).order('created_at').limit(50000);
      if (shop) q = q.eq('seller_id', shop);
      const { data } = await q;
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
      let q = supabase
        .from('refunds')
        .select(shop ? '*, orders(order_no, ship_name), sub_orders!inner(seller_id, shop_id)' : '*, orders(order_no, ship_name), sub_orders(shop_id)')
        .gte('created_at', from)
        .lte('created_at', to)
        .order('created_at')
        .limit(50000);
      if (shop) q = q.eq('sub_orders.seller_id', shop);
      const { data } = await q;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      rows = ((data ?? []) as any[]).map((r) => ({
        created: ist(r.created_at),
        order_no: (r.orders as { order_no: string } | null)?.order_no ?? '',
        customer: (r.orders as { ship_name: string } | null)?.ship_name ?? '',
        shop_id: (r.sub_orders as { shop_id: string } | null)?.shop_id ?? '',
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
  const csv = '﻿' + Papa.unparse(rows.length ? rows : [{ note: shop ? 'No rows for this shop in this date range' : 'No rows in this date range' }]);
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="crackers-${params.kind}${shopTag}-${fromDay}-to-${toDay}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
