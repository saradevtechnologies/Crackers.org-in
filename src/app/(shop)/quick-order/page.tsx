import { createClient } from '@/lib/supabase/server';
import { getLang, getT } from '@/lib/i18n';
import type { Category } from '@/lib/types';
import { productPhotos } from '@/lib/product-facts';
import { sampleImageFor } from '@/lib/sample-images';
import { bulkPricesFor } from '@/lib/pricing';
import { getBulkMin } from '@/lib/settings';
import { QuickOrder, type QoProduct } from './QuickOrder';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Quick order' };

export default async function QuickOrderPage({ searchParams }: { searchParams: { shop?: string; cat?: string } }) {
  const supabase = createClient();
  const lang = getLang();
  const t = getT();
  const [{ data: cats }, { data: rows }, { data: shops }] = await Promise.all([
    supabase.from('categories').select('*').order('sort'),
    supabase
      .from('products')
      .select('id, seller_id, shop_id, category_id, name, mrp, price, pieces_per_box, offer_text, is_green, in_stock, image_url, image_urls')
      .eq('active', true)
      .order('name')
      .limit(3000),
    supabase.from('public_shops').select('id, shop_id, min_order').order('shop_id'),
  ]);
  const products: QoProduct[] = (rows ?? []).map((p) => ({
    id: p.id,
    sellerId: p.seller_id,
    shopId: p.shop_id,
    categoryId: p.category_id,
    name: p.name,
    mrp: Number(p.mrp),
    price: Number(p.price),
    pieces: p.pieces_per_box ?? null,
    offer: p.offer_text ?? null,
    green: p.is_green,
    inStock: p.in_stock,
    image: productPhotos(p)[0] ?? sampleImageFor(p.name) ?? null,
  }));
  // Active bulk buyers only (null for everyone else, so no bulk price reaches their page).
  const bulkMap = await bulkPricesFor(products.map((p) => p.id));
  const bulk = bulkMap ? { prices: Object.fromEntries(bulkMap), min: await getBulkMin() } : null;
  const categories = ((cats ?? []) as Category[]).map((c) => ({ id: c.id, slug: c.slug, name: lang === 'hi' && c.name_hi ? c.name_hi : c.name }));
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">{t('qo.title')}</h1>
      </div>
      <QuickOrder
        products={products}
        categories={categories}
        shops={(shops ?? []).map((s) => ({ sellerId: s.id, shopId: s.shop_id, min: Number(s.min_order) }))}
        initialShop={/^\d{5}$/.test(searchParams.shop ?? '') ? searchParams.shop! : ''}
        initialCat={searchParams.cat ?? ''}
        bulk={bulk}
      />
    </div>
  );
}
