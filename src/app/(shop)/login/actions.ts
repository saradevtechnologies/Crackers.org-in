'use server';

import { createClient } from '@/lib/supabase/server';
import { getLang } from '@/lib/i18n';
import { passwordAttempt } from '@/lib/password-login';

/** Email + password sign-in for sellers, admins and bulk buyers (rules in lib/password-login.ts). */
export async function passwordLogin(emailRaw: string, password: string, kind: 'staff' | 'bulk') {
  const r = await passwordAttempt(createClient(), emailRaw, password, kind, getLang());
  if (r.ok) return { ok: true, role: r.role };
  return r.noUser ? { error: r.error, noUser: true } : { error: r.error };
}
