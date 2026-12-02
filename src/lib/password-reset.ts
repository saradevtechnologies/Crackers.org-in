import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkCode, generateCode, isFreshlyVerified, newRow, resendWait, type OtpRow } from '@/lib/otp-core';
import { sendOtp } from '@/lib/otp-sender';
import { clear, record, usage } from '@/lib/rate-limit';
import { phoneGate } from '@/lib/phone-gate';
export { needsPhoneCheck, phoneCheckOn, phoneGate, resetBlocked } from '@/lib/phone-gate';

/*
 * Which sessions may set a password.
 * Supabase marks every email sign-in (invite link, reset link, typed code) and every SMS login the same way
 * ("otp" in the JWT), so the session can't say how it was made. Instead the server records it at the moment
 * it verifies an email link or code (openEmailLink, verifyEmailCode): one row in rate_limits, tied to that
 * exact browser session, valid for an hour. Only those sessions may open the password form.
 */
const LINK_WINDOW_SEC = 60 * 60;
type LinkKind = 'invite' | 'recovery';
const linkKey = (kind: LinkKind, userId: string, sessionId: string) => `email_link:${kind}:${userId}:${sessionId}`;

/** User and session ids from an access token (already checked by Supabase when it was issued). */
export function tokenIds(accessToken: string | undefined | null) {
  if (!accessToken) return null;
  try {
    const p = JSON.parse(Buffer.from(accessToken.split('.')[1], 'base64url').toString('utf8')) as { sub?: string; session_id?: string };
    return p.sub && p.session_id ? { userId: p.sub, sessionId: p.session_id } : null;
  } catch {
    return null;
  }
}

/** Call right after an email link or code was verified, with the new session's access token. */
export async function markEmailVerified(accessToken: string | undefined | null, kind: LinkKind) {
  const ids = tokenIds(accessToken);
  if (ids) await record(linkKey(kind, ids.userId, ids.sessionId));
}

/**
 * Did this session come from an email link or code (invite / reset) in the last hour?
 * Only call after supabase.auth.getUser() has verified the user with the server.
 */
export async function linkSession(supabase: SupabaseClient) {
  const { data } = await supabase.auth.getSession();
  const ids = tokenIds(data.session?.access_token);
  if (!ids) return { invite: false, recovery: false };
  const [i, r] = await Promise.all([
    usage(linkKey('invite', ids.userId, ids.sessionId), LINK_WINDOW_SEC),
    usage(linkKey('recovery', ids.userId, ids.sessionId), LINK_WINDOW_SEC),
  ]);
  return { invite: i.count > 0, recovery: r.count > 0 };
}

/** After a password is set, the session can't open the password form again. */
export async function clearEmailVerified(supabase: SupabaseClient) {
  const { data } = await supabase.auth.getSession();
  const ids = tokenIds(data.session?.access_token);
  if (!ids) return;
  await Promise.all([clear(linkKey('invite', ids.userId, ids.sessionId)), clear(linkKey('recovery', ids.userId, ids.sessionId))]);
}

/** The email-link session plus what must happen before the password form (see phoneGate). */
export async function resetGate(supabase: SupabaseClient, profile: Parameters<typeof phoneGate>[1]) {
  const link = await linkSession(supabase);
  return { link, firstTime: link.invite, gate: phoneGate(link, profile) };
}

async function sendTimes(userId: string) {
  const admin = createAdminClient();
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { data } = await admin.from('rate_limits').select('created_at').eq('key', `stepup_send:${userId}`).gte('created_at', since);
  return (data ?? []).map((r) => new Date(r.created_at as string).getTime());
}

/** Sends a new code unless it's too soon. Returns seconds to wait (0 when sent). */
export async function sendStepUpCode(userId: string, phone: string) {
  const wait = resendWait(await sendTimes(userId));
  if (wait > 0) return { ok: false as const, wait };
  const admin = createAdminClient();
  const code = generateCode();
  const { error } = await admin.from('step_up_otps').upsert({ user_id: userId, ...newRow(code, userId), created_at: new Date().toISOString() });
  if (error) return { ok: false as const, wait: 0, failed: true };
  await admin.from('rate_limits').insert({ key: `stepup_send:${userId}` });
  try {
    await sendOtp(phone, code);
  } catch {
    return { ok: false as const, wait: 0, failed: true };
  }
  return { ok: true as const, wait: 30 };
}

/** Seconds until another code may be sent, and whether an unexpired, unlocked code is waiting. */
export async function stepUpState(userId: string) {
  const admin = createAdminClient();
  const { data } = await admin.from('step_up_otps').select('*').eq('user_id', userId).maybeSingle();
  const row = data as OtpRow | null;
  return {
    wait: resendWait(await sendTimes(userId)),
    pending: !!row && !row.verified_at && new Date(row.expires_at).getTime() > Date.now() && row.attempts < 5,
    verified: isFreshlyVerified(row),
  };
}

export async function verifyStepUpCode(userId: string, code: string) {
  const admin = createAdminClient();
  const { data } = await admin.from('step_up_otps').select('*').eq('user_id', userId).maybeSingle();
  const r = checkCode(data as OtpRow | null, code, userId);
  if (r.row) await admin.from('step_up_otps').update({ attempts: r.row.attempts, verified_at: r.row.verified_at }).eq('user_id', userId);
  return r;
}

export async function stepUpVerified(userId: string) {
  const admin = createAdminClient();
  const { data } = await admin.from('step_up_otps').select('verified_at').eq('user_id', userId).maybeSingle();
  return isFreshlyVerified(data as OtpRow | null);
}

export async function clearStepUp(userId: string) {
  const admin = createAdminClient();
  await admin.from('step_up_otps').delete().eq('user_id', userId);
}
