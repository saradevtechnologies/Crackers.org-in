'use client';

import Link from 'next/link';
import { useDeferredValue, useMemo, useState } from 'react';
import { estimate, useEstimate } from '@/lib/estimate';
import { inr } from '@/lib/format';
import { useT } from '@/components/Lang';
import { ProductImage } from '@/components/ProductImage';
import { Icon } from '@/components/ui';
import { Dialog } from '@/components/Feedback';

export interface QoProduct {
  id: string;
  sellerId: string;
  shopId: string;
  categoryId: number | null;
  name: string;
  mrp: number;
  price: number;
  pieces: number | null;
  offer: string | null;
  green: boolean;
  inStock: boolean;
  image: string | null;
}

type Sort = 'name' | 'low' | 'high' | 'off';
const offPct = (mrp: number, price: number) => (mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0);

/** Only for active bulk buyers: product id → bulk price, and the whole-order bulk minimum. */
export type QoBulk = { prices: Record<string, number>; min: number } | null;

/**
 * One page to pick boxes of many crackers. Quantities live in the estimate (same as Add to estimate),
 * so they survive reloads and carry on to checkout. Prices are only shown: place_order prices the order again.
 */
export function QuickOrder({
  products,
  categories,
  shops,
  initialShop,
  initialCat,
  bulk,
}: {
  products: QoProduct[];
  categories: { id: number; slug: string; name: string }[];
  shops: { sellerId: string; shopId: string; min: number }[];
  initialShop: string;
  initialCat: string;
  bulk: QoBulk;
}) {
  const t = useT();
  const lines = useEstimate();
  const [q, setQ] = useState('');
  const query = useDeferredValue(q.trim().toLowerCase());
  const [shop, setShop] = useState(initialShop);
  const [cat, setCat] = useState(categories.find((c) => c.slug === initialCat)?.id ?? 0);
  const [green, setGreen] = useState(false);
  const [inStock, setInStock] = useState(false);
  const [offers, setOffers] = useState(false);
  const [sort, setSort] = useState<Sort>('name');
  const [minDialog, setMinDialog] = useState(false);

  // What this customer pays per box: their bulk price if they have one for it, else the normal price.
  const unit = (id: string, normal: number) => bulk?.prices[id] ?? normal;
  const price = (p: QoProduct) => unit(p.id, p.price);
  const off = (p: QoProduct) => offPct(p.mrp, price(p));

  const qty = useMemo(() => new Map(lines.map((l) => [l.productId, l.qty])), [lines]);
  const shopsWithProducts = useMemo(() => shops.filter((s) => products.some((p) => p.shopId === s.shopId)), [shops, products]);

  const shown = useMemo(() => {
    const list = products.filter(
      (p) =>
        (!shop || p.shopId === shop) &&
        (!cat || p.categoryId === cat) &&
        (!green || p.green) &&
        (!inStock || p.inStock) &&
        (!offers || p.offer || off(p) > 0) &&
        (!query || p.name.toLowerCase().includes(query)),
    );
    const by: Record<Sort, (a: QoProduct, b: QoProduct) => number> = {
      name: (a, b) => a.name.localeCompare(b.name),
      low: (a, b) => price(a) - price(b),
      high: (a, b) => price(b) - price(a),
      off: (a, b) => off(b) - off(a),
    };
    return list.sort(by[sort]);
  }, [products, shop, cat, green, inStock, offers, query, sort, bulk]); // eslint-disable-line react-hooks/exhaustive-deps

  // Grouped by category, in the category order.
  const groups = useMemo(() => {
    const order = [...categories.map((c) => c.id), 0];
    const map = new Map<number, QoProduct[]>();
    shown.forEach((p) => {
      const k = p.categoryId ?? 0;
      map.set(k, [...(map.get(k) ?? []), p]);
    });
    return order.filter((k) => map.has(k)).map((k) => ({ id: k, name: categories.find((c) => c.id === k)?.name ?? 'Other', items: map.get(k)! }));
  }, [shown, categories]);

  const setBoxes = (p: QoProduct, n: number) => {
    const v = Math.max(0, Math.min(9999, Math.floor(n) || 0));
    if (qty.has(p.id)) estimate.setQty(p.id, v);
    else if (v > 0)
      estimate.add({ productId: p.id, sellerId: p.sellerId, shopId: p.shopId, name: p.name, price: p.price, mrp: p.mrp, image: p.image }, v);
  };

  // Totals over the whole estimate (also items added on other pages).
  const totals = useMemo(() => {
    const byShop = new Map<string, { shopId: string; amount: number }>();
    let boxes = 0;
    let mrp = 0;
    let total = 0;
    lines.forEach((l) => {
      const each = unit(l.productId, l.price);
      boxes += l.qty;
      mrp += l.mrp * l.qty;
      total += each * l.qty;
      const s = byShop.get(l.sellerId) ?? { shopId: l.shopId, amount: 0 };
      s.amount += each * l.qty;
      byShop.set(l.sellerId, s);
    });
    const mins = Array.from(byShop.entries()).map(([sellerId, s]) => {
      const min = shops.find((x) => x.sellerId === sellerId)?.min ?? 0;
      return { shopId: s.shopId, amount: s.amount, min, short: Math.max(0, min - s.amount) };
    });
    return { boxes, mrp, total, save: Math.max(0, mrp - total), mins, bulkShort: bulk && boxes ? Math.max(0, bulk.min - total) : 0 };
  }, [lines, shops, bulk]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = !!(shop || cat || green || inStock || offers || query);
  const chip = (on: boolean) =>
    `whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${on ? 'border-maroon bg-maroon text-white' : 'border-line bg-white text-navy hover:border-gold'}`;

  return (
    <div className="flex flex-col gap-4 pb-44 md:pb-36">
      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-3 shadow-soft">
        <div className="grid gap-2 sm:grid-cols-[1fr_220px_190px]">
          <label className="relative">
            <span className="sr-only">{t('qo.search')}</span>
            <Icon name="search" size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input className="input h-11 w-full pl-9" placeholder={t('qo.search')} value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <label>
            <span className="sr-only">{t('qo.allShops')}</span>
            <select className="input h-11 w-full" value={shop} onChange={(e) => setShop(e.target.value)}>
              <option value="">{t('qo.allShops')}</option>
              {shopsWithProducts.map((s) => (
                <option key={s.shopId} value={s.shopId}>
                  {t('qo.shopOpt', { id: s.shopId, min: inr(s.min) })}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="sr-only">{t('qo.sort')}</span>
            <select className="input h-11 w-full" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="name">{t('qo.sort')}: {t('qo.sortName')}</option>
              <option value="low">{t('qo.sortLow')}</option>
              <option value="high">{t('qo.sortHigh')}</option>
              <option value="off">{t('qo.sortOff')}</option>
            </select>
          </label>
        </div>
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          <button type="button" className={chip(!cat)} onClick={() => setCat(0)}>
            {t('qo.allCats')}
          </button>
          {categories.map((c) => (
            <button key={c.id} type="button" className={chip(cat === c.id)} onClick={() => setCat(cat === c.id ? 0 : c.id)}>
              {c.name}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-pressed={green} className={chip(green)} onClick={() => setGreen(!green)}>
            {t('qo.green')}
          </button>
          <button type="button" aria-pressed={inStock} className={chip(inStock)} onClick={() => setInStock(!inStock)}>
            {t('qo.inStock')}
          </button>
          <button type="button" aria-pressed={offers} className={chip(offers)} onClick={() => setOffers(!offers)}>
            {t('qo.offers')}
          </button>
          <span className="ml-auto text-sm text-muted">{t('qo.count', { n: shown.length })}</span>
          {filtered && (
            <button
              type="button"
              className="text-sm font-medium text-maroon underline"
              onClick={() => {
                setQ('');
                setShop('');
                setCat(0);
                setGreen(false);
                setInStock(false);
                setOffers(false);
              }}
            >
              {t('qo.clear')}
            </button>
          )}
        </div>
      </div>

      {/* Price list */}
      {groups.length ? (
        groups.map((g) => (
          <section key={g.id} className="overflow-hidden rounded-2xl border border-line bg-white shadow-soft">
            <h2 className="border-b border-line bg-cream px-4 py-2.5 text-sm font-semibold uppercase tracking-wide text-maroon-dark">
              {g.name} <span className="font-normal normal-case text-muted">· {g.items.length}</span>
            </h2>
            <div className="hidden grid-cols-[minmax(0,2.4fr)_90px_90px_100px_90px_150px_100px] gap-3 border-b border-line px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted lg:grid">
              <span>{t('qo.col.product')}</span>
              <span>{t('qo.col.contents')}</span>
              <span className="text-right">{t('qo.col.mrp')}</span>
              <span className="text-right">{t('qo.col.box')}</span>
              <span className="text-right">{t('qo.col.piece')}</span>
              <span className="text-center">{t('qo.col.qty')}</span>
              <span className="text-right">{t('qo.col.amount')}</span>
            </div>
            <ul className="divide-y divide-[#F0E9DC]">
              {g.items.map((p) => {
                const n = qty.get(p.id) ?? 0;
                const pct = off(p);
                const each = price(p);
                const hasBulk = !!bulk && bulk.prices[p.id] !== undefined;
                const perPiece = p.pieces ? Math.round((each / p.pieces) * 100) / 100 : null;
                return (
                  <li
                    key={p.id}
                    className={`grid grid-cols-[56px_minmax(0,1fr)] gap-x-3 gap-y-2 px-4 py-3 lg:grid-cols-[minmax(0,2.4fr)_90px_90px_100px_90px_150px_100px] lg:items-center ${n ? 'bg-[#FFFBF2]' : ''}`}
                  >
                    <div className="contents lg:flex lg:items-center lg:gap-3">
                      <Link href={`/products/${p.id}`} className="row-span-2 lg:row-span-1">
                        <ProductImage src={p.image} alt={p.name} className="h-14 w-14 flex-none" />
                      </Link>
                      <div className="min-w-0">
                        <Link href={`/products/${p.id}`} className="font-medium text-navy hover:text-maroon">
                          {p.name}
                        </Link>
                        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                          <span>{t('card.shop', { id: p.shopId })}</span>
                          {p.green && <span className="font-semibold text-leaf-dark">Green</span>}
                          {pct > 0 && <span className="font-semibold text-maroon">{t('card.off', { n: pct })}</span>}
                        </p>
                        {p.offer && <p className="text-xs font-semibold text-gold-text">🎁 {p.offer}</p>}
                        {/* Phone: prices under the name */}
                        <p className="mt-1 flex flex-wrap items-baseline gap-x-2 text-sm lg:hidden">
                          {hasBulk ? (
                            <>
                              <span className="font-semibold text-[#1E3A6B]">{inr(each)}</span>
                              <span className="rounded bg-[#E8EEF8] px-1.5 text-[10px] font-semibold uppercase text-[#1E3A6B]">{t('qo.bulkTag')}</span>
                              <span className="text-xs text-[#8A7F72] line-through">{inr(p.price)}</span>
                            </>
                          ) : (
                            <>
                              <span className="font-semibold text-maroon">{inr(p.price)}</span>
                              {p.mrp > p.price && <span className="text-xs text-[#8A7F72] line-through">{inr(p.mrp)}</span>}
                              {bulk && <span className="text-[10px] text-muted">{t('price.noBulkShort')}</span>}
                            </>
                          )}
                          <span className="text-xs text-muted">
                            {p.pieces ? `${t('qo.pcs', { n: p.pieces })} · ${inr(perPiece ?? 0)}/pc` : ''}
                          </span>
                        </p>
                      </div>
                    </div>
                    <span className="hidden text-sm lg:block">{p.pieces ? t('qo.pcs', { n: p.pieces }) : '—'}</span>
                    <span className="num hidden text-right text-sm text-[#8A7F72] line-through lg:block">{p.mrp > each ? inr(p.mrp) : ''}</span>
                    {hasBulk ? (
                      <span className="num hidden text-right lg:block">
                        <span className="block font-semibold text-[#1E3A6B]">{inr(each)}</span>
                        <span className="block text-[11px] text-muted">
                          <span className="rounded bg-[#E8EEF8] px-1 font-semibold uppercase text-[#1E3A6B]">{t('qo.bulkTag')}</span>{' '}
                          <span className="line-through">{inr(p.price)}</span>
                        </span>
                      </span>
                    ) : (
                      <span className="num hidden text-right lg:block">
                        <span className="block font-semibold text-maroon">{inr(p.price)}</span>
                        {bulk && <span className="block text-[10px] text-muted">{t('price.noBulkShort')}</span>}
                      </span>
                    )}
                    <span className="num hidden text-right text-sm lg:block">{perPiece !== null ? inr(perPiece) : '—'}</span>
                    <div className="col-start-2 flex items-center justify-between gap-3 lg:col-start-auto lg:contents">
                      {p.inStock ? (
                        <div className="flex items-center justify-center gap-1">
                          <button type="button" aria-label={`${t('qo.less')}: ${p.name}`} className="h-9 w-9 rounded-full border border-line bg-white text-lg font-semibold text-navy disabled:opacity-40" disabled={!n} onClick={() => setBoxes(p, n - 1)}>
                            −
                          </button>
                          <input
                            aria-label={`${t('qo.col.qty')}: ${p.name}`}
                            inputMode="numeric"
                            className="input h-9 w-14 px-1 text-center"
                            value={n || ''}
                            placeholder="0"
                            onChange={(e) => setBoxes(p, Number(e.target.value.replace(/\D/g, '')))}
                          />
                          <button type="button" aria-label={`${t('qo.more')}: ${p.name}`} className="h-9 w-9 rounded-full border border-maroon bg-maroon text-lg font-semibold text-white" onClick={() => setBoxes(p, n + 1)}>
                            +
                          </button>
                        </div>
                      ) : (
                        <span className="text-center text-xs font-semibold text-muted">{t('card.out')}</span>
                      )}
                      <span className={`num text-right font-semibold ${n ? 'text-navy' : 'text-muted'}`}>{inr(each * n)}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      ) : (
        <p className="rounded-2xl border border-dashed border-line bg-white p-8 text-center text-muted">{t('qo.none')}</p>
      )}

      {/* Summary: fixed at the bottom */}
      <div data-bottom-bar className="fixed inset-x-0 bottom-[58px] z-30 border-t border-line bg-white/95 shadow-[0_-10px_30px_-18px_rgba(58,42,5,.45)] backdrop-blur md:bottom-0">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-3">
          {bulk && totals.boxes > 0 && (
            <p className={`text-xs ${totals.bulkShort > 0 ? 'font-semibold text-[#1E3A6B]' : 'text-leaf-dark'}`}>
              {totals.bulkShort > 0
                ? `ⓘ ${t('qo.bulkShort', { min: inr(bulk.min), amount: inr(totals.bulkShort) })}`
                : `✓ ${t('qo.bulkOk', { min: inr(bulk.min) })}`}
            </p>
          )}
          {totals.mins.some((m) => m.short > 0) && (
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {totals.mins.map((m) => (
                <li key={m.shopId} className={m.short > 0 ? 'font-semibold text-maroon' : 'text-leaf-dark'}>
                  {m.short > 0 ? `⚠ ${t('qo.minShort', { shop: m.shopId, amount: inr(m.short), min: inr(m.min) })}` : `✓ ${t('qo.minOk', { shop: m.shopId })}`}
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              <div>
                <dt className="text-xs text-muted">{t('qo.items', { n: totals.boxes })}</dt>
                <dd className="num text-lg font-semibold text-navy">{inr(totals.total)}</dd>
              </div>
              {totals.save > 0 && (
                <div>
                  <dt className="text-xs text-muted">{t('qo.save')}</dt>
                  <dd className="num font-semibold text-leaf-dark">{inr(totals.save)}</dd>
                </div>
              )}
              {totals.mrp > totals.total && (
                <div className="hidden sm:block">
                  <dt className="text-xs text-muted">{t('qo.mrpTotal')}</dt>
                  <dd className="num text-[#8A7F72] line-through">{inr(totals.mrp)}</dd>
                </div>
              )}
            </dl>
            <div className="ml-auto flex gap-2">
              <Link href="/estimate" className="btn-ghost min-h-[44px]">
                {t('qo.review')}
              </Link>
              {totals.boxes > 0 && !totals.mins.some((m) => m.short > 0) ? (
                <Link href="/checkout" className="btn-primary min-h-[44px]">
                  {t('qo.checkout')}
                </Link>
              ) : (
                // Looks inactive; tapping it explains the minimum order.
                <button type="button" aria-disabled="true" onClick={() => setMinDialog(true)} className="btn-primary min-h-[44px] cursor-not-allowed opacity-50">
                  {t('qo.checkout')}
                </button>
              )}
            </div>
          </div>
          <p className="text-[11px] text-muted">{t(bulk ? 'qo.bulkView' : 'qo.bulkNote')}</p>
        </div>
      </div>

      <Dialog
        open={minDialog}
        onClose={() => setMinDialog(false)}
        title={t('qo.minDialogTitle')}
        footer={
          <button type="button" className="btn-primary min-h-[44px]" onClick={() => setMinDialog(false)}>
            {t('qo.ok')}
          </button>
        }
      >
        <div className="flex items-start gap-2">
          <Icon name="alert" size={18} className="mt-0.5 flex-none text-gold-text" />
          <p>{t('qo.minNote')}</p>
        </div>
        {totals.mins.some((m) => m.short > 0) && (
          <ul className="mt-3 flex flex-col gap-1">
            {totals.mins
              .filter((m) => m.short > 0)
              .map((m) => (
                <li key={m.shopId} className="font-semibold text-maroon">
                  ⚠ {t('qo.minShort', { shop: m.shopId, amount: inr(m.short), min: inr(m.min) })}
                </li>
              ))}
          </ul>
        )}
      </Dialog>
    </div>
  );
}
