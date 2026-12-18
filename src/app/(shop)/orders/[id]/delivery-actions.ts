'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { errMsg } from '@/lib/format';
import { flushWhatsappQueue } from '@/lib/whatsapp';
import { sendDeliveryCode, verifyDeliveryCode } from '@/lib/delivery-otp';
import type { IssueType } from '@/lib/types';

/** The signed-in customer's own dispatched part, with the order's mobile (RLS: only the buyer reads it). */
async function myPart(subId: string) {
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { error: 'Please log in again.' } as const;
  const { data } = await supabase.from('sub_orders').select('id, status, order_id, orders!inner(customer_id, ship_phone)').eq('id', subId).maybeSingle();
  const o = data?.orders as unknown as { customer_id: string; ship_phone: string } | undefined;
  if (!data || o?.customer_id !== auth.user.id) return { error: 'Order not found.' } as const;
  return { supabase, userId: auth.user.id, part: data, phone: o.ship_phone } as const;
}

/** QR damaged: send a code to the order's mobile number. */
export async function requestDeliveryCode(subId: string) {
  const m = await myPart(subId);
  if ('error' in m) return { error: m.error };
  if (m.part.status !== 'dispatched') return { error: 'This parcel is not on its way.' };
  const r = await sendDeliveryCode(m.userId, subId, m.phone);
  return r.ok ? { ok: true } : { error: r.error };
}

/** Checks the code and returns the handover code to show the lorry office. */
export async function verifyDeliveryCodeAction(subId: string, code: string) {
  const m = await myPart(subId);
  if ('error' in m) return { error: m.error };
  const r = await verifyDeliveryCode(m.userId, subId, code);
  if (!r.ok) {
    const msg = { missing: 'Ask for a code first.', expired: 'That code has expired. Ask for a new one.', locked: 'Too many wrong tries. Ask for a new code.', wrong: `Wrong code. ${r.attemptsLeft} tries left.` };
    return { error: msg[r.reason] };
  }
  const { data, error } = await m.supabase.rpc('customer_get_handover_code', { p_sub_id: subId });
  if (error) return { error: errMsg(error) };
  return { ok: true, handoverCode: data as string };
}

export async function confirmByCode(orderId: string, subId: string) {
  const supabase = createClient();
  const { error } = await supabase.rpc('customer_confirm_by_code', { p_sub_id: subId });
  if (error) return { error: errMsg(error) };
  await flushWhatsappQueue();
  revalidatePath(`/orders/${orderId}`);
  return { ok: true };
}

const TYPES: IssueType[] = ['not_received', 'damaged', 'missing_items', 'wrong_items', 'other'];

/** Problem with a delivered parcel (within the window). photoPath: own folder in the private delivery-issues bucket. */
export async function reportDeliveryIssue(orderId: string, subId: string, type: string, note: string, photoPath: string | null) {
  if (!TYPES.includes(type as IssueType)) return { error: 'Choose what went wrong.' };
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (photoPath && !photoPath.startsWith(`${auth.user?.id}/`)) return { error: 'Photo upload failed. Try again.' };
  const { error } = await supabase.rpc('customer_report_issue', { p_sub_id: subId, p_type: type, p_note: note.trim() || null, p_photo_url: photoPath });
  if (error) return { error: errMsg(error) };
  await flushWhatsappQueue();
  revalidatePath(`/orders/${orderId}`);
  return { ok: true };
}
