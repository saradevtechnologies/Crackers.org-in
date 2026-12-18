import 'server-only';
import { createClient as createSupabase, type SupabaseClient, type User } from '@supabase/supabase-js';

/**
 * For API calls from a mobile app: `Authorization: Bearer <Supabase access token>`.
 * The client acts as that user, so RLS and auth.uid() work exactly as on the website.
 */
export async function bearerClient(req: Request): Promise<{ supabase: SupabaseClient; user: User } | null> {
  const m = req.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i);
  if (!m) return null;
  const supabase = createSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: `Bearer ${m[1]}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.auth.getUser(m[1]);
  if (error || !data.user) return null;
  return { supabase, user: data.user };
}
