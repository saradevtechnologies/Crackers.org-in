import type { EmailOtpType } from '@supabase/supabase-js';
import { safeNext } from '@/lib/safe-next';

/** Email link types /auth/confirm accepts. */
export const LINK_TYPES: EmailOtpType[] = ['invite', 'recovery', 'email', 'signup', 'magiclink', 'email_change'];

/** Codes typed from an email: password reset first, then a first-time invite. */
export const CODE_TYPES: EmailOtpType[] = ['recovery', 'invite'];

/** Where a verified email link or code goes next. Resets always pass the phone check page; invites always set a password. */
export function destinationFor(type: string | null | undefined, next?: string | null) {
  if (type === 'recovery') return '/auth/reset-verify';
  if (type === 'invite') return '/auth/set-password';
  // Other email logins: /auth/landing sends admins and sellers to their dashboard.
  const n = safeNext(next, '');
  return n ? `/auth/landing?next=${encodeURIComponent(n)}` : '/auth/landing';
}

/** 6 to 10 digits: Supabase's "Email OTP length" setting (default 6). */
export const EMAIL_CODE_RE = /^\d{6,10}$/;
