import 'server-only';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import { homeForRole } from '@/lib/landing';
import type { BulkApplication, Profile, Seller } from '@/lib/types';

export interface SessionUser {
  id: string;
  email?: string;
  phone?: string;
}

/** Cached per request, so the header, banner and page share one lookup. */
export const getSession = cache(async function getSession() {
  const supabase = createClient();
  // getClaims checks the login token's signature locally (the project uses ES256 signing keys), instead of a
  // round trip to Supabase Auth on every page. Sensitive actions still call auth.getUser() themselves.
  const { data } = await supabase.auth.getClaims();
  const c = data?.claims;
  const user: SessionUser | null = c?.sub ? { id: c.sub, email: (c.email as string | undefined) || undefined, phone: (c.phone as string | undefined) || undefined } : null;
  if (!user) return { supabase, user: null, profile: null as Profile | null };
  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single();
  return { supabase, user, profile: (profile as Profile | null) ?? null };
});

export async function requireUser(next = '/') {
  const s = await getSession();
  if (!s.user || !s.profile) redirect(`/login?next=${encodeURIComponent(next)}`);
  return s as typeof s & { user: NonNullable<typeof s.user>; profile: Profile };
}

export async function requireAdmin() {
  const s = await requireUser('/admin');
  if (s.profile.role !== 'admin') redirect('/');
  return { ...s, isOwner: s.profile.admin_level === 'owner' };
}

/** Owner-only pages (settings, payouts, team, activity log, exports). Staff are sent to the dashboard. */
export async function requireOwner() {
  const s = await requireAdmin();
  if (!s.isOwner) redirect('/admin?denied=1');
  return s;
}

/** Where someone should land after logging in when they weren't heading anywhere in particular. */
export function homeFor(profile: Pick<Profile, 'role'> | null) {
  return homeForRole(profile?.role);
}

/** Returns the signed-in user's seller row (any status). Redirects if they have none. */
export async function requireSeller() {
  const s = await requireUser('/seller');
  const { data: seller } = await s.supabase.from('sellers').select('*').eq('user_id', s.user.id).maybeSingle();
  if (!seller) redirect('/sell');
  return { ...s, seller: seller as Seller };
}

/** The signed-in user's bulk application, if they are a bulk buyer (any status). */
export const getBulkAccount = cache(async function getBulkAccount() {
  const s = await getSession();
  if (!s.user || s.profile?.account_type !== 'bulk') return { ...s, bulk: null as BulkApplication | null, bulkActive: false };
  const [{ data: app }, { data: active }] = await Promise.all([
    s.supabase.from('bulk_applications').select('*').eq('user_id', s.user.id).maybeSingle(),
    s.supabase.rpc('is_bulk_buyer'),
  ]);
  return { ...s, bulk: (app as BulkApplication | null) ?? null, bulkActive: active === true };
});
