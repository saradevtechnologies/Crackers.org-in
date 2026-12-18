import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getBulkAccount } from '@/lib/auth';

/**
 * Bulk prices for these products, ONLY for an active bulk buyer.
 * For anyone else the query is skipped entirely, so no bulk price can end up in the page HTML.
 * (RLS on product_bulk_prices enforces the same rule in the database.)
 */
export async function bulkPricesFor(productIds: string[]): Promise<Map<string, number> | null> {
  const { supabase, bulkActive } = await getBulkAccount();
  if (!bulkActive) return null;
  return fetchBulkPrices(supabase, productIds);
}

/** In batches of 150 ids, so long lists (Quick order loads up to 3000) stay within URL and row limits. */
export async function fetchBulkPrices(supabase: SupabaseClient, productIds: string[]) {
  const map = new Map<string, number>();
  const batches: string[][] = [];
  for (let i = 0; i < productIds.length; i += 150) batches.push(productIds.slice(i, i + 150));
  const results = await Promise.all(
    batches.map((ids) => supabase.from('product_bulk_prices').select('product_id, bulk_price').in('product_id', ids)),
  );
  results.forEach(({ data }) => (data ?? []).forEach((r) => map.set(r.product_id as string, Number(r.bulk_price))));
  return map;
}
