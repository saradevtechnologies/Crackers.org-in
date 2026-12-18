import { createAdminClient } from '@/lib/supabase/admin';
import { flushWhatsappQueue } from '@/lib/whatsapp';

/**
 * Daily delivery job (0020), before the morning summary:
 *  1. WhatsApp reminders to customers who haven't scanned (day X and day X + 2 after dispatch);
 *  2. auto-confirm on day Y, only after both reminders and never with an open problem.
 * Both are safe to run twice: a parcel is reminded at most once a day and confirmed once.
 * Called by Vercel Cron (vercel.json, 7:30 IST) with `Authorization: Bearer $CRON_SECRET`.
 */
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return new Response('Unauthorized', { status: 401 });

  const db = createAdminClient();
  const reminders = await db.rpc('send_delivery_reminders');
  const autoConfirmed = await db.rpc('auto_confirm_deliveries');
  await flushWhatsappQueue().catch(() => null);

  const error = reminders.error?.message ?? autoConfirmed.error?.message;
  return Response.json(
    { ok: !error, reminded: reminders.data ?? 0, autoConfirmed: autoConfirmed.data ?? 0, ...(error ? { error } : {}) },
    { status: error ? 500 : 200 },
  );
}
