'use server';

import { revalidatePath } from 'next/cache';
import { getSession } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { limit } from '@/lib/rate-limit';
import { toE164 } from '@/lib/validate';
import { flushWhatsappQueue, waLink, whatsappMode } from '@/lib/whatsapp';
import { runWhatsappHealth } from '@/lib/whatsapp-health';

async function adminId() {
  const { user, profile } = await getSession();
  return user && profile?.role === 'admin' ? user.id : null;
}

/** Runs every check now. Sends no message. */
export async function checkWhatsapp() {
  const me = await adminId();
  if (!me) return { error: 'Not allowed.' };
  const rl = await limit([{ key: `wa_check:${me}`, max: 20, windowSec: 600 }]);
  if (!rl.ok) return { error: 'Too many checks. Wait a few minutes.' };
  const h = await runWhatsappHealth().catch(() => null);
  if (!h) return { error: 'Could not run the checks. Run 0012_whatsapp_orders.sql in Supabase first.' };
  revalidatePath('/admin', 'layout');
  return { ok: true };
}

/** Sends a real test message. Manual mode returns a WhatsApp link to open instead. */
export async function sendWhatsappTest(mobile: string) {
  const me = await adminId();
  if (!me) return { error: 'Not allowed.' };
  const phone = toE164(String(mobile ?? ''));
  if (!phone) return { error: 'Enter a 10-digit mobile number.' };
  const time = new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });
  const text = `this is a test message sent at ${time}. WhatsApp is working.`;
  if (whatsappMode() === 'manual') return { link: waLink(phone, `crackers.org.in: ${text}`) };

  const rl = await limit([{ key: `wa_test:${me}`, max: 5, windowSec: 3600 }]);
  if (!rl.ok) return { error: 'You can send 5 tests an hour. Try again later.' };
  const { data, error } = await createAdminClient()
    .from('notifications')
    .insert({ to_phone: phone, to_name: 'Test', kind: 'test', message: text, template_params: ['there', 'TEST', text] })
    .select('id')
    .single();
  if (error) return { error: 'Could not queue the test. Run 0012_whatsapp_orders.sql in Supabase first.' };
  await flushWhatsappQueue();
  revalidatePath('/admin', 'layout');
  return { id: data.id as number };
}

/** Where a test message has got to. */
export async function whatsappTestStatus(id: number) {
  if (!(await adminId())) return { error: 'Not allowed.' };
  const { data } = await createAdminClient().from('notifications').select('status, error, delivered_at, read_at').eq('id', id).eq('kind', 'test').maybeSingle();
  if (!data) return { error: 'Test not found.' };
  return { status: data.read_at ? 'read' : data.delivered_at ? 'delivered' : (data.status as string), detail: data.error as string | null };
}

/** Manual mode: the admin says whether the test arrived. */
export async function recordManualTest(arrived: boolean) {
  if (!(await adminId())) return { error: 'Not allowed.' };
  const { error } = await createAdminClient()
    .from('whatsapp_health')
    .update({ manual_test_ok: arrived === true, manual_test_at: new Date().toISOString() })
    .eq('id', 1);
  if (error) return { error: 'Could not save. Run 0012_whatsapp_orders.sql in Supabase first.' };
  return checkWhatsapp();
}
