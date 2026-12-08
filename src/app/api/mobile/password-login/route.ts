import { createClient } from '@supabase/supabase-js';
import { passwordAttempt } from '@/lib/password-login';

export const dynamic = 'force-dynamic';

/**
 * Mobile app: email + password login for sellers (and bulk buyers), with the same lock-out as the website.
 * POST { email, password, kind?: 'staff' | 'bulk', lang?: 'en' | 'hi' }
 *   → { ok: true, role, access_token, refresh_token }   the app passes both to supabase.auth.setSession()
 *   → { error, noUser? }
 * Admins use the website: they get an error and no session.
 */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { email?: string; password?: string; kind?: string; lang?: string } | null;
  if (!b?.email || !b.password) return Response.json({ error: 'Enter your email and password.' }, { status: 400 });
  // A fresh client per request that keeps nothing: the tokens go back to the app only.
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const r = await passwordAttempt(supabase, String(b.email), String(b.password), b.kind === 'bulk' ? 'bulk' : 'staff', b.lang === 'hi' ? 'hi' : 'en');
  if (!r.ok) return Response.json(r.noUser ? { error: r.error, noUser: true } : { error: r.error }, { status: 401 });
  if (r.role === 'admin') {
    // 'local': a global sign-out would also log the admin out of the website.
    await supabase.auth.signOut({ scope: 'local' });
    return Response.json({ error: 'Admins use the website: crackers.org.in/admin' }, { status: 403 });
  }
  return Response.json({ ok: true, role: r.role, access_token: r.session.access_token, refresh_token: r.session.refresh_token });
}
