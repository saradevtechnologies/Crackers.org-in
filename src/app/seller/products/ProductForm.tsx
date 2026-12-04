'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { Category, Product } from '@/lib/types';
import { ErrorNote, Field } from '@/components/ui';
import { MoneyField } from '@/components/MoneyField';
import { PhotoSlots } from './PhotoSlots';
import { productPhotos } from '@/lib/product-facts';
import { deleteProduct, saveProduct } from './actions';
import { useConfirm } from '@/components/Feedback';

export function ProductForm({
  product,
  categories,
  bulkPrice = null,
}: {
  product: Product | null;
  categories: Category[];
  bulkPrice?: number | null;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  // Sample pictures shown for the demo catalogue are not real uploads, so they don't count here.
  const [photos, setPhotos] = useState<string[]>(product ? productPhotos(product) : []);
  const [pending, start] = useTransition();
  const ask = useConfirm();

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const num = (k: string) => (String(f.get(k) ?? '').trim() === '' ? null : Number(f.get(k)));
    start(async () => {
      const res = await saveProduct(product?.id ?? null, {
        name: String(f.get('name')),
        category_id: num('category_id'),
        description: String(f.get('description') ?? '') || null,
        pack_info: String(f.get('pack_info') ?? '') || null,
        mrp: num('mrp') ?? 0,
        price: num('price') ?? 0,
        bulk_price: num('bulk_price'),
        is_green: f.get('is_green') === 'on',
        in_stock: f.get('in_stock') === 'on',
        active: f.get('active') === 'on',
        image_urls: photos,
        pieces_per_box: num('pieces_per_box'),
        offer_text: String(f.get('offer_text') ?? '').trim() || null,
      });
      if (res.error) return setError(res.error);
      router.push('/seller/products');
      router.refresh();
    });
  };

  return (
    <form onSubmit={submit} className="grid max-w-3xl gap-4 rounded-2xl border border-line bg-white p-5 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <PhotoSlots value={photos} onChange={setPhotos} onError={setError} />
      </div>
      <div className="sm:col-span-2">
        <Field label="Product name" name="name" defaultValue={product?.name} required />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="category_id" className="text-sm font-medium">
          Category
        </label>
        <select id="category_id" name="category_id" className="input" defaultValue={product?.category_id ?? ''}>
          <option value="">Choose a category</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div />
      <MoneyField label="MRP per box (₹)" name="mrp" defaultValue={product?.mrp} required />
      <MoneyField label="Selling price per box (₹)" name="price" defaultValue={product?.price} required />
      <Field
        label="Pieces in one box"
        name="pieces_per_box"
        type="number"
        min={1}
        step={1}
        inputMode="numeric"
        defaultValue={product?.pieces_per_box ?? ''}
        hint="Customers see the price per piece from this."
      />
      <Field label="Offer (optional)" name="offer_text" maxLength={120} defaultValue={product?.offer_text ?? ''} placeholder="Buy 10 boxes, get 1 free" />
      <div className="sm:col-span-2">
        <MoneyField
          label="Bulk price (₹)"
          name="bulk_price"
          defaultValue={bulkPrice ?? ''}
          hint="Optional. Only verified shop owners see this. Bulk orders are ₹5 lakh and above."
        />
      </div>
      <div className="flex flex-col gap-1.5 sm:col-span-2">
        <label htmlFor="pack_info" className="text-sm font-medium">
          Pack contents
        </label>
        <textarea id="pack_info" name="pack_info" rows={3} className="input" defaultValue={product?.pack_info ?? ''} placeholder="10 pieces per box" />
      </div>
      <div className="flex flex-col gap-1.5 sm:col-span-2">
        <label htmlFor="description" className="text-sm font-medium">
          Description
        </label>
        <textarea id="description" name="description" rows={3} className="input" defaultValue={product?.description ?? ''} />
      </div>
      <div className="flex flex-wrap gap-5 text-sm sm:col-span-2">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="is_green" className="h-5 w-5 accent-maroon" defaultChecked={product?.is_green ?? false} /> Green cracker
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="in_stock" className="h-5 w-5 accent-maroon" defaultChecked={product?.in_stock ?? true} /> In stock
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="active" className="h-5 w-5 accent-maroon" defaultChecked={product?.active ?? true} /> Listed on the site
        </label>
      </div>
      <div className="sm:col-span-2">
        <ErrorNote msg={error} />
      </div>
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <button className="btn-primary" disabled={pending}>
          {pending ? 'Saving…' : 'Save product'}
        </button>
        {product && (
          <button
            type="button"
            className="btn-ghost text-maroon"
            disabled={pending}
            onClick={async () => {
              const ok = await ask({ title: `Delete ${product.name}?`, body: <p>It disappears from the shop straight away. Past orders keep their details.</p>, confirmLabel: 'Delete product', tone: 'danger' });
              if (!ok) return;
              start(async () => {
                const r = await deleteProduct(product.id);
                if (r.error) return setError(r.error);
                router.push('/seller/products');
                router.refresh();
              });
            }}
          >
            Delete
          </button>
        )}
      </div>
    </form>
  );
}
