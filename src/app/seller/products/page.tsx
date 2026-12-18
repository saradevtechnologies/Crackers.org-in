import Link from 'next/link';
import { requireSeller } from '@/lib/auth';
import { inr } from '@/lib/format';
import type { Product } from '@/lib/types';
import { Badge, Empty, PageTitle } from '@/components/ui';
import { ProductImage } from '@/components/ProductImage';
import { ProductToggles } from './ProductToggles';
import { FilterChips, NoMatches, Pager, SearchBox, cleanSearch, listHref, pageOf, rangeOf } from '@/components/ListControls';

const SHOW = [
  { key: 'listed', label: 'Listed' },
  { key: 'hidden', label: 'Hidden' },
  { key: 'out', label: 'Out of stock' },
  { key: 'nophoto', label: 'No photo' },
  { key: 'green', label: 'Green' },
] as const;

export default async function SellerProducts({ searchParams }: { searchParams: { q?: string; show?: string; cat?: string; page?: string } }) {
  const { supabase, seller } = await requireSeller();
  const q = cleanSearch(searchParams.q);
  const show = SHOW.find((x) => x.key === searchParams.show)?.key ?? null;
  const cat = Number(searchParams.cat) || null;
  const page = pageOf(searchParams.page);

  let query = supabase
    .from('products')
    .select('*, categories(name), product_bulk_prices(bulk_price)', { count: 'exact' })
    .eq('seller_id', seller.id)
    .order('created_at', { ascending: false });
  if (q) query = query.ilike('name', `%${q}%`);
  if (cat) query = query.eq('category_id', cat);
  if (show === 'listed') query = query.eq('active', true);
  if (show === 'hidden') query = query.eq('active', false);
  if (show === 'out') query = query.eq('in_stock', false);
  if (show === 'nophoto') query = query.is('image_url', null);
  if (show === 'green') query = query.eq('is_green', true);
  const [{ data, count }, { count: all }, { data: cats }] = await Promise.all([
    query.range(...rangeOf(page)),
    supabase.from('products').select('id', { count: 'exact', head: true }).eq('seller_id', seller.id),
    supabase.from('categories').select('id, name').order('sort'),
  ]);
  const total = count ?? 0;
  const cur = { q: q || null, show, cat: cat ? String(cat) : null };
  const href = (patch: Record<string, string | null>) => listHref('/seller/products', cur, patch);
  const isFiltered = !!(q || show || cat);
  const products = (data ?? []) as (Product & {
    categories: { name: string } | null;
    product_bulk_prices: { bulk_price: number } | null;
  })[];
  return (
    <div>
      <PageTitle
        title="Products"
        sub={`${all ?? 0} products${isFiltered ? ` · ${total} match` : ''}`}
        action={
          <div className="flex gap-2">
            <Link href="/seller/products/import" className="btn-ghost">
              Upload CSV
            </Link>
            <Link href="/seller/products/new" className="btn-primary">
              Add product
            </Link>
          </div>
        }
      />
      <div className="mb-4 flex flex-col gap-3">
        <SearchBox q={q} placeholder="Search your products by name" keep={{ show, cat: cur.cat }} />
        <FilterChips label="Show" items={[{ href: href({ show: null }), label: 'All', active: !show }, ...SHOW.map((x) => ({ href: href({ show: x.key }), label: x.label, active: show === x.key }))]} />
        {!!cats?.length && (
          <FilterChips
            label="Category"
            items={[{ href: href({ cat: null }), label: 'All', active: !cat }, ...cats.map((c) => ({ href: href({ cat: String(c.id) }), label: c.name, active: cat === c.id }))]}
          />
        )}
      </div>
      {products.length ? (
        <>
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Product</th>
                <th>Category</th>
                <th>Price</th>
                <th>Bulk</th>
                <th>In stock</th>
                <th>Listed</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id}>
                  <td>
                    <div className="flex items-center gap-3">
                      <ProductImage src={p.image_url} alt={p.name} className="h-11 w-11 flex-none" />
                      <div>
                        <p className="font-medium">{p.name}</p>
                        {p.is_green && <Badge tone="green">Green</Badge>}
                        {!p.image_url && <Badge tone="red">No photo: add 1 to list it</Badge>}
                      </div>
                    </div>
                  </td>
                  <td>{p.categories?.name ?? '—'}</td>
                  <td>
                    {inr(p.price)} <span className="text-xs text-muted line-through">{inr(p.mrp)}</span>
                  </td>
                  <td>{p.product_bulk_prices ? `Bulk ${inr(p.product_bulk_prices.bulk_price)}` : '—'}</td>
                  <ProductToggles id={p.id} inStock={p.in_stock} active={p.active} />
                  <td>
                    <Link href={`/seller/products/${p.id}`} className="font-medium">
                      Edit
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager page={page} total={total} href={(n) => href({ page: String(n) })} />
        </>
      ) : isFiltered ? (
        <NoMatches filtered clearHref="/seller/products" empty="" />
      ) : (
        <Empty
          title="Add your first product"
          body="Add products one by one, or upload your price list as a CSV file."
          href="/seller/products/new"
          cta="Add product"
        />
      )}
    </div>
  );
}
