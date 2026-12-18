import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { bulkPricesFor } from '@/lib/pricing';
import { getT } from '@/lib/i18n';
import type { Product } from '@/lib/types';
import { discountPct, inr } from '@/lib/format';
import { ProductImage } from '@/components/ProductImage';
import { QtyAdd } from './QtyAdd';
import { Gallery } from './Gallery';
import { LicenceVerified } from './LicenceVerified';
import { productFacts, productPhotos } from '@/lib/product-facts';
import { Badge, Icon } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function ProductPage({ params }: { params: { id: string } }) {
  const { supabase } = await getSession();
  const t = getT();
  // Product, its shop's minimum order and bulk prices in one round of queries.
  const [{ data }, bulk] = await Promise.all([
    supabase.from('products').select('*, categories(name, slug), public_shops(min_order)').eq('id', params.id).maybeSingle(),
    bulkPricesFor([params.id]),
  ]);
  if (!data) notFound();
  const p = data as Product & { categories: { name: string; slug: string } | null; public_shops: { min_order: number } | null };
  const shop = p.public_shops;
  const f = productFacts(p);
  const off = discountPct(p.mrp, p.price);
  const bulkPrice = bulk?.get(p.id) ?? null;

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Gallery photos={productPhotos(p)} name={p.name} />
      <div className="flex flex-col gap-4">
        {p.categories && (
          <Link href={`/products?cat=${p.categories.slug}`} className="text-sm">
            {p.categories.name}
          </Link>
        )}
        <div className="flex flex-wrap gap-1.5">
          {p.is_green && <Badge tone="green">Green cracker</Badge>}
          <Badge tone="gold">Verified seller</Badge>
          {off > 0 && <Badge tone="red">{off}% off</Badge>}
        </div>
        <div>
          <h1 className="text-2xl font-semibold leading-snug">{p.name}</h1>
          <p className="flex flex-wrap items-center gap-x-1 text-sm text-muted">
            <span>
              Sold by <Link href={`/products?shop=${p.shop_id}`}>Shop {p.shop_id}</Link>
            </span>
            {/* public_shops lists only approved shops, and approval means an admin checked the licence. */}
            {shop && (
              <>
                <span aria-hidden="true">·</span>
                <LicenceVerified />
              </>
            )}
          </p>
        </div>
        {bulk && bulkPrice ? (
          <div className="flex flex-col gap-1">
            <span className="w-fit rounded-full bg-[#E8EEF8] px-3 py-1 text-sm font-semibold text-[#1E3A6B]">
              {t('price.bulk')} {inr(bulkPrice)}
            </span>
            <p className="flex items-baseline gap-2 text-sm text-muted">
              {t('price.normal')} <span className="line-through">{inr(p.price)}</span>
              {p.mrp > p.price && <span className="text-[#8A7F72] line-through">MRP {inr(p.mrp)}</span>}
            </p>
          </div>
        ) : (
          <>
            <p className="flex items-baseline gap-3">
              <span className="text-3xl font-semibold text-maroon">{inr(p.price)}</span>
              {p.mrp > p.price && <span className="text-[#8A7F72] line-through">MRP {inr(p.mrp)}</span>}
            </p>
            {bulk && <p className="rounded-xl bg-[#EFEBE4] px-3 py-2 text-sm text-[#4A4238]">{t('price.noBulk')}</p>}
          </>
        )}
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          {(
            [
              ['Price per box', inr(f.box)],
              ['Pieces in a box', f.pieces ? String(f.pieces) : '—'],
              ['Price per piece', f.perPiece !== null ? inr(f.perPiece) : '—'],
              ['MRP per box', inr(f.mrp)],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="rounded-xl border border-line bg-white p-3">
              <dt className="text-xs text-muted">{k}</dt>
              <dd className="font-semibold text-navy">{v}</dd>
            </div>
          ))}
        </dl>
        {(p.offer_text || f.off > 0) && (
          <p className="rounded-xl bg-gold-light px-3 py-2 text-sm font-medium text-gold-text">
            🎁 {[f.off > 0 ? `${f.off}% off MRP` : '', p.offer_text ?? ''].filter(Boolean).join(' · ')}
          </p>
        )}
        {p.pack_info && (
          <div className="rounded-2xl border border-line bg-white p-4 text-sm">
            <p className="mb-1 font-medium">What's inside</p>
            <p className="whitespace-pre-line text-[#4A4238]">{p.pack_info}</p>
          </div>
        )}
        {p.description && <p className="whitespace-pre-line text-sm text-[#4A4238]">{p.description}</p>}
        <div className="grid grid-cols-2 gap-3 text-xs text-[#4A4238]">
          <div className="rounded-xl border border-line bg-white p-3">
            Minimum order from this shop
            <p className="text-sm font-medium text-navy">{inr(shop?.min_order ?? 0)}</p>
          </div>
          <div className="rounded-xl border border-line bg-white p-3">
            Delivery
            <p className="text-sm font-medium text-navy">Lorry parcel, to-pay</p>
          </div>
        </div>
        <QtyAdd product={p} />
        <Link href="/safety" className="flex items-center gap-2 text-sm">
          <Icon name="shield" size={18} /> Read the safety instructions
        </Link>
      </div>
    </div>
  );
}
