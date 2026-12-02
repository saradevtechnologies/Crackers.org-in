'use server';

import { getSession } from '@/lib/auth';
import { adminSearch, type SearchHit } from '@/lib/admin-search';

/** Quick search for the Ctrl+K palette. Admins only. */
export async function quickSearch(q: string): Promise<SearchHit[]> {
  const { supabase, profile } = await getSession();
  if (profile?.role !== 'admin') return [];
  return adminSearch(supabase, q, 6);
}
