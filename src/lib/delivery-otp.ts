import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkCode, generateCode, newRow, resendWait, type OtpRow } from '@/lib/otp-core';
import { sendOtp } from '@/lib/otp-sender';
import { limit } from '@/lib/rate-limit';

/**
 * Step-up OTP for "QR damaged? Get code" (0020): same rules as otp-core (6 digits, 10 min, 5 tries),
 * one row per customer and sub-order in delivery_code_otps. At most 3 codes per order part per day.
 * The hash salt is "<user>:<sub_order>" so a code for one parcel can't unlock another.
 */
const salt = (userId: string, subId: string) => `${userId}:${subId}`;

export async function sendDeliveryCode(userId: string, subId: string, phone: string) {
  const admin = createAdminClient();
  const { data: sends } = await admin
    .from('rate_limits')
    .select('created_at')
    .eq('key', `delcode:${subId}`)
    .gte('created_at', new Date(Date.now() - 3600_000).toISOString());
  const wait = resendWait((sends ?? []).map((r) => new Date(r.created_at as string).getTime()));
  if (wait > 0) return { ok: false as const, error: `Please wait ${wait} seconds before asking for another code.` };
  const day = await limit([{ key: `delcode_day:${subId}`, max: 3, windowSec: 86400 }]);
  if (!day.ok) return { ok: false as const, error: 'Too many codes today for this parcel. Contact support.' };
  const code = generateCode();
  const { error } = await admin
    .from('delivery_code_otps')
    .upsert({ user_id: userId, sub_order_id: subId, ...newRow(code, salt(userId, subId)), created_at: new Date().toISOString() });
  if (error) return { ok: false as const, error: 'Could not send a code. Try again.' };
  await admin.from('rate_limits').insert({ key: `delcode:${subId}` });
  try {
    await sendOtp(phone, code);
  } catch {
    return { ok: false as const, error: 'Could not send a code. Try again.' };
  }
  return { ok: true as const };
}

export async function verifyDeliveryCode(userId: string, subId: string, code: string) {
  const admin = createAdminClient();
  const { data } = await admin.from('delivery_code_otps').select('*').eq('user_id', userId).eq('sub_order_id', subId).maybeSingle();
  const r = checkCode(data as OtpRow | null, code, salt(userId, subId));
  if (r.row) {
    await admin
      .from('delivery_code_otps')
      .update({ attempts: r.row.attempts, verified_at: r.row.verified_at })
      .eq('user_id', userId)
      .eq('sub_order_id', subId);
  }
  return r;
}
