'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { errMsg } from '@/lib/format';
import { flushWhatsappQueue } from '@/lib/whatsapp';

/** `ref` is the 12-digit UPI UTR or the 10–22 character bank reference; the database checks which applies. */
export async function submitPayment(orderId: string, ref: string, proofPath: string | null) {
  const supabase = createClient();
  const { error } = await supabase.rpc('submit_payment', {
    p_order_id: orderId,
    p_ref: ref.replace(/\s/g, ''),
    p_proof_path: proofPath,
  });
  if (error) return { error: errMsg(error) };
  revalidatePath(`/orders/${orderId}`);
  return { ok: true };
}

/** "I received it": marks this shop's parcel delivered (0017). */
export async function confirmReceived(orderId: string, subOrderId: string) {
  const supabase = createClient();
  const { error } = await supabase.rpc('customer_confirm_received', { p_sub_id: subOrderId });
  if (error) return { error: errMsg(error) };
  await flushWhatsappQueue();
  revalidatePath(`/orders/${orderId}`);
  revalidatePath('/orders');
  return { ok: true };
}

/** "Not received yet": stops reminders and the automatic confirmation; admins follow up. */
export async function reportNotReceived(orderId: string, subOrderId: string, note: string) {
  const supabase = createClient();
  const { error } = await supabase.rpc('customer_report_not_received', { p_sub_id: subOrderId, p_note: note.trim() || null });
  if (error) return { error: errMsg(error) };
  revalidatePath(`/orders/${orderId}`);
  return { ok: true };
}

export async function cancelOrder(orderId: string) {
  const supabase = createClient();
  const { error } = await supabase.rpc('cancel_my_order', { p_order_id: orderId });
  if (error) return { error: errMsg(error) };
  revalidatePath(`/orders/${orderId}`);
  return { ok: true };
}
