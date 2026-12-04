import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { safeNext } from '@/lib/safe-next';
import { LINK_TYPES } from '@/lib/email-links';

/**
 * Landing point for every email link. Three shapes arrive here:
 *
 * 1. Our templates (supabase/templates):  ?token_hash=…&type=recovery
 *    → /auth/open, a page with a "Continue" button. The token is only used when the person taps it,
 *      so email scanners that open links in advance (Outlook Safe Links, antivirus) can't burn it.
 * 2. PKCE links:  ?code=…  → exchanged here.
 * 3. Supabase's default templates:  #access_token=…&type=recovery  (or #error_code=otp_expired)
 *    The part after # never reaches the server, so we hand over to /auth/finish, which reads it in the
 *    browser. Browsers keep the # part across this redirect.
 */
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type') as EmailOtpType | null;
  const code = url.searchParams.get('code');
  const next = safeNext(url.searchParams.get('next'), '');

  if (tokenHash && type && LINK_TYPES.includes(type)) {
    const dest = new URL('/auth/open', url.origin);
    dest.searchParams.set('token_hash', tokenHash);
    dest.searchParams.set('type', type);
    if (next) dest.searchParams.set('next', next);
    return NextResponse.redirect(dest);
  }

  if (code) {
    const { error } = await createClient().auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(`/auth/landing${next ? `?next=${encodeURIComponent(next)}` : ''}`, url.origin));
    return NextResponse.redirect(new URL('/auth/link-expired', url.origin));
  }

  const dest = new URL('/auth/finish', url.origin);
  if (next) dest.searchParams.set('next', next);
  return NextResponse.redirect(dest);
}
