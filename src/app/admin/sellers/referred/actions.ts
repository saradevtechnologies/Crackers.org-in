'use server';

import { revalidatePath } from 'next/cache';
import { getSession } from '@/lib/auth';
import { approveReferral, rejectReferral } from '@/lib/referrals';

async function adminSession() {
  const s = await getSession();
  return s.user && s.profile?.role === 'admin' ? { supabase: s.supabase, id: s.user.id } : null;
}

export async function approveReferred(id: string) {
  const me = await adminSession();
  if (!me) return { error: 'Not allowed.' };
  const r = await approveReferral(id, me.id);
  revalidatePath('/admin', 'layout');
  if ('error' in r) return { error: r.error };
  await me.supabase.rpc('log_activity', { p_action: 'referral.approve', p_target_type: 'seller', p_target_id: r.sellerId, p_details: { shop_id: r.shopId, invited: r.invited } });
  return { ok: true as const, shopId: r.shopId, sellerId: r.sellerId, invited: r.invited };
}

export async function rejectReferred(id: string, reason: string) {
  const me = await adminSession();
  if (!me) return { error: 'Not allowed.' };
  if (!reason.trim()) return { error: 'Choose or type a reason.' };
  const r = await rejectReferral(id, me.id, reason.trim());
  revalidatePath('/admin', 'layout');
  if ('error' in r) return { error: r.error };
  await me.supabase.rpc('log_activity', { p_action: 'referral.reject', p_target_type: 'referral', p_target_id: id, p_details: { reason: reason.trim().slice(0, 500) } });
  return { ok: true as const };
}
