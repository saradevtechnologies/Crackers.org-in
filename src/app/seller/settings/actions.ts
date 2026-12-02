'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { errMsg } from '@/lib/format';
import { flushWhatsappQueue } from '@/lib/whatsapp';
import { limit } from '@/lib/rate-limit';

/** Asks for a new payout account. Takes effect only after an owner approves; the shop's WhatsApp is alerted. */
export async function requestPayoutChange(input: { name: string; number: string; ifsc: string; upi: string }) {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { error: 'Please log in again.' };
  const rl = await limit([{ key: `payout_change:${data.user.id}`, max: 5, windowSec: 86400 }]);
  if (!rl.ok) return { error: 'Too many requests today. Call the crackers.org.in team.' };
  const { error } = await supabase.rpc('request_payout_change', {
    p_account_name: input.name,
    p_account_number: input.number,
    p_ifsc: input.ifsc,
    p_upi_id: input.upi,
  });
  if (error) return { error: errMsg(error) };
  await flushWhatsappQueue();
  revalidatePath('/seller/settings');
  return { ok: true };
}

export async function cancelPayoutChange() {
  const supabase = createClient();
  const { error } = await supabase.rpc('cancel_payout_change');
  if (error) return { error: errMsg(error) };
  revalidatePath('/seller/settings');
  return { ok: true };
}
