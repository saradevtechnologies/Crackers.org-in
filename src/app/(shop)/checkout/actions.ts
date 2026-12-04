'use server';

import { createClient } from '@/lib/supabase/server';
import { errMsg } from '@/lib/format';
import { createAdminClient } from '@/lib/supabase/admin';
import { flushWhatsappQueue } from '@/lib/whatsapp';

export interface ShipInput {
  name: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
}

export async function placeOrder(
  items: { product_id: string; qty: number }[],
  ship: ShipInput,
  orderType: 'retail' | 'bulk',
  whatsapp: boolean,
): Promise<{ orderId?: string; error?: string }> {
  const supabase = createClient();
  const phone = ship.phone.replace(/[\s-]/g, '');
  // Save the WhatsApp choice first, so the messages below respect it.
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { error: 'Sign in again.' };
  const { error: wErr } = await supabase.from('profiles').update({ whatsapp_opt_in: whatsapp === true }).eq('id', auth.user.id);
  // Never message someone who said no; a Yes that can't be saved must not stop the order.
  if (wErr && !whatsapp) return { error: 'Could not save your WhatsApp choice. Try again.' };
  const { data, error } = await supabase.rpc('place_order', {
    p_items: items,
    p_ship: { ...ship, phone },
    p_order_type: orderType,
  });
  if (error) return { error: errMsg(error) };
  // Remember the name for next time (the phone is the login, so it is never overwritten here)
  await supabase.from('profiles').update({ full_name: ship.name }).eq('id', auth.user.id).is('full_name', null);
  // Order details on WhatsApp. A message problem never fails the order.
  if (whatsapp) {
    try {
      await createAdminClient().rpc('queue_order_details', { p_order_id: data as string });
      await flushWhatsappQueue();
    } catch {
      console.error('[whatsapp] order details were not queued');
    }
  }
  return { orderId: data as string };
}
