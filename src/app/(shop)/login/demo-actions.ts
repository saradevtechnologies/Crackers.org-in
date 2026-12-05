'use server';

// TEMPORARY DEMO ACCESS: remove when SMS OTP goes live (see lib/demo-phone.ts).

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { clientIp, limit } from '@/lib/rate-limit';
import { DEMO_EMAIL, DEMO_OTP, demoOtpOn, isDemoPhone } from '@/lib/demo-access';

/** Is the fixed demo code available for this number right now? (No SMS is sent for it.) */
export async function demoOtpStart(phone: string) {
  return { on: demoOtpOn() && isDemoPhone(phone) };
}

/** Checks the fixed code and signs the test customer in (session cookies are set here). */
export async function demoOtpVerify(phone: string, code: string) {
  if (!demoOtpOn() || !isDemoPhone(phone)) return { ok: false as const };
  const rl = await limit([
    { key: `demo_otp:${phone}`, max: 10, windowSec: 900 },
    { key: `demo_otp_ip:${clientIp()}`, max: 10, windowSec: 900 },
  ]);
  if (!rl.ok) return { ok: false as const, limited: true };
  if (code !== DEMO_OTP) return { ok: false as const };

  // One-time email token for the test account (nothing is emailed), exchanged for a normal session.
  const { data: link, error } = await createAdminClient().auth.admin.generateLink({ type: 'magiclink', email: DEMO_EMAIL });
  if (error || !link.properties?.email_otp) return { ok: false as const };
  const supabase = createClient();
  const { data, error: vErr } = await supabase.auth.verifyOtp({ email: DEMO_EMAIL, token: link.properties.email_otp, type: 'email' });
  if (vErr || !data.user) return { ok: false as const };
  // Safety: the demo email must belong to the demo number.
  if (`+${data.user.phone ?? ''}` !== phone) {
    await supabase.auth.signOut();
    return { ok: false as const };
  }
  const { data: profile } = await supabase.from('profiles').select('full_name, role').eq('id', data.user.id).maybeSingle();
  return { ok: true as const, role: (profile?.role as string | undefined) ?? null, named: !!profile?.full_name };
}
