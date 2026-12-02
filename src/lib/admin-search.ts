import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { inr } from '@/lib/format';

export interface SearchHit {
  type: 'order' | 'seller' | 'bulk' | 'lr';
  title: string;
  sub: string;
  href: string;
  status: string;
}

/** Strip characters PostgREST treats as syntax, so the input can only ever be a value. */
export function cleanQuery(q: string) {
  return (q ?? '').trim().replace(/[%_,()*\\]/g, '').slice(0, 60);
}

/** One search across orders (no., phone, name, UTR), sellers, bulk applications and LR numbers. */
export async function adminSearch(supabase: SupabaseClient, raw: string, perType = 8): Promise<SearchHit[]> {
  const q = cleanQuery(raw);
  if (q.length < 2) return [];
  const digits = q.replace(/\D/g, '');
  const like = `%${q}%`;
  const phone = digits.length >= 4 && digits.length === q.replace(/[\s+-]/g, '').length ? `%${digits.slice(-10)}%` : null;
  const orderCols = 'id, order_no, ship_name, ship_phone, total, status, utr';

  const [byNo, byPhone, byName, byUtr, sellers, bulk, lr] = await Promise.all([
    /^ORD-?\d+$/i.test(q)
      ? supabase.from('orders').select(orderCols).eq('order_no', `ORD-${digits}`).limit(1)
      : supabase.from('orders').select(orderCols).ilike('order_no', like).limit(perType),
    phone ? supabase.from('orders').select(orderCols).ilike('ship_phone', phone).order('created_at', { ascending: false }).limit(perType) : Promise.resolve({ data: [] }),
    phone ? Promise.resolve({ data: [] }) : supabase.from('orders').select(orderCols).ilike('ship_name', like).order('created_at', { ascending: false }).limit(perType),
    /^[A-Za-z0-9]{6,22}$/.test(q) ? supabase.from('orders').select(orderCols).ilike('utr', like).limit(perType) : Promise.resolve({ data: [] }),
    /^\d{5}$/.test(q)
      ? supabase.from('sellers').select('id, shop_id, company_name, contact_phone, status').eq('shop_id', q).limit(1)
      : supabase.from('sellers').select('id, shop_id, company_name, contact_phone, status').ilike(phone ? 'contact_phone' : 'company_name', phone ?? like).limit(perType),
    /^BLK-?\d+$/i.test(q)
      ? supabase.from('bulk_applications').select('id, application_no, shop_name, phone, status').eq('application_no', `BLK-${digits}`).limit(1)
      : supabase.from('bulk_applications').select('id, application_no, shop_name, phone, status').ilike(phone ? 'phone' : 'shop_name', phone ?? like).limit(perType),
    supabase.from('sub_orders').select('id, order_id, shop_id, lr_number, transport_name, status').ilike('lr_number', like).limit(perType),
  ]);

  type O = { id: string; order_no: string; ship_name: string; ship_phone: string; total: number; status: string; utr: string | null };
  const seen = new Set<string>();
  const hits: SearchHit[] = [];
  for (const o of [...(byNo.data ?? []), ...(byUtr.data ?? []), ...(byPhone.data ?? []), ...(byName.data ?? [])] as O[]) {
    if (seen.has(o.id)) continue;
    seen.add(o.id);
    hits.push({
      type: 'order',
      title: `${o.order_no} · ${o.ship_name}`,
      sub: `${o.ship_phone} · ${inr(o.total)}${o.utr ? ` · ref ${o.utr}` : ''}`,
      href: `/admin/orders/${o.id}`,
      status: o.status.replace(/_/g, ' '),
    });
  }
  (sellers.data ?? []).forEach((s) =>
    hits.push({ type: 'seller', title: `Shop ${s.shop_id} · ${s.company_name}`, sub: s.contact_phone, href: `/admin/sellers/${s.id}`, status: s.status }),
  );
  (bulk.data ?? []).forEach((b) =>
    hits.push({ type: 'bulk', title: `${b.application_no} · ${b.shop_name}`, sub: b.phone, href: `/admin/bulk?tab=${b.status}`, status: b.status.replace('_', ' ') }),
  );
  (lr.data ?? []).forEach((s) =>
    hits.push({ type: 'lr', title: `LR ${s.lr_number} · Shop ${s.shop_id}`, sub: s.transport_name ?? '', href: `/admin/orders/${s.order_id}`, status: s.status }),
  );
  return hits;
}
