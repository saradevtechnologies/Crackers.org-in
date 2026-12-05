import { PageHeader } from '@/components/admin/kit';
import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { inr } from '@/lib/format';
import type { Product } from '@/lib/types';
import { Badge } from '@/components/ui';
import { ActionButton } from '@/components/ActionButton';
import { setProductActive } from '../actions';
import { cleanSearch, FilterChips, listHref, NoMatches, pageOf, Pager, PER_PAGE, rangeOf, SearchBox } from '@/components/ListControls';

const SHOW = [
  { key: 'listed', label: 'Listed' },
  { key: 'unlisted', label: 'Unlisted' },
  { key: 'green', label: 'Green' },
] as const;

export default async function AdminProducts({ searchParams }: { searchParams: { q?: string; show?: string; page?: string } }) {
  const { supabase } = await requireAdmin();
  const q = cleanSearch(searchParams.q);
  const page = pageOf(searchParams.page);
  const show = SHOW.find((x) => x.key === searchParams.show)?.key;
  let query = supabase.from('products').select('*', { count: 'exact' }).order('created_at', { ascending: false });
  if (q) query = /^\d{5}$/.test(q) ? query.eq('shop_id', q) : query.ilike('name', `%${q.replace(/_/g, '')}%`);
  if (show === 'listed') query = query.eq('active', true);
  if (show === 'unlisted') query = query.eq('active', false);
  if (show === 'green') query = query.eq('is_green', true);
  const { data, count: total } = await query.range(...rangeOf(page, PER_PAGE * 2));
  const products = (data ?? []) as Product[];
  const href = (patch: Record<string, string | null>) => listHref('/admin/products', { q, show }, patch);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader icon="grid" title="Catalogue review" sub="Unlist banned items such as series crackers (laris) or barium-based products." />
      <SearchBox q={q} placeholder="Product name or 5-digit shop ID" keep={{ show }} />
      <FilterChips items={[{ href: href({ show: null }), label: 'All', active: !show }, ...SHOW.map((x) => ({ href: href({ show: x.key }), label: x.label, active: show === x.key }))]} />
      {!products.length ? (
        <NoMatches filtered={!!(q || show)} clearHref="/admin/products" empty="No products yet." />
      ) : (
      <div className="table-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>Product</th>
              <th>Shop</th>
              <th>Price</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id}>
                <td>
                  <Link href={`/products/${p.id}`}>{p.name}</Link> {p.is_green && <Badge tone="green">Green</Badge>}
                </td>
                <td>{p.shop_id}</td>
                <td>{inr(p.price)}</td>
                <td>{p.active ? <Badge tone="green">Listed</Badge> : <Badge>Unlisted</Badge>}</td>
                <td>
                  <ActionButton
                    action={setProductActive.bind(null, p.id, !p.active)}
                    label={p.active ? 'Unlist' : 'List again'}
                    className="btn-ghost min-h-[36px]"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
      <Pager page={page} total={total ?? 0} per={PER_PAGE * 2} href={(n) => href({ page: String(n) })} />
    </div>
  );
}
