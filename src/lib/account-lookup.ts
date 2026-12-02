import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';

/** Does this email have a login? Server only (service role). Callers rate-limit it. */
export async function emailHasLogin(email: string) {
  const { data, error } = await createAdminClient().rpc('find_user_by_email', { p_email: email.trim().toLowerCase() });
  if (error) throw new Error('Account lookup failed');
  return !!data;
}
