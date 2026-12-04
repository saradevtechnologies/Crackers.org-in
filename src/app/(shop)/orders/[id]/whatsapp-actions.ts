'use server';

import { revalidatePath } from 'next/cache';
import { getSession } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { limit } from '@/lib/rate-limit';
import { flushWhatsappQueue, whatsappMode } from '@/lib/whatsapp';

/** The customer asks for their own order details again. Goes only to the order's own number. */
export async function sendOrderToMe(orderId: string) {
  const { supabase, user } = await getSession();
  if (!user) return { error: 'Sign in again.' };
  if (whatsappMode() !== 'cloud') return { error: 'Use Open in WhatsApp.' };
  const { data: o } = await supabase.from('orders').select('id').eq('id', orderId).eq('customer_id', user.id).maybeSingle();
  if (!o) return { error: 'Order not found.' };
  const rl = await limit([
    { key: `wa_order:${o.id}`, max: 3, windowSec: 86400 },
    { key: `wa_order_user:${user.id}`, max: 10, windowSec: 86400 },
  ]);
  if (!rl.ok) return { error: 'Already sent a few times today. Use Open in WhatsApp.' };
  const { error } = await createAdminClient().rpc('queue_order_details', { p_order_id: o.id, p_again: true });
  if (error) return { error: 'Could not send it now. Use Open in WhatsApp.' };
  await flushWhatsappQueue();
  revalidatePath(`/orders/${o.id}`);
  return { ok: true };
}
