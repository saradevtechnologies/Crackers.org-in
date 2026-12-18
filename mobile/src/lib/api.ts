import { supabase } from './supabase';

const SITE = (process.env.EXPO_PUBLIC_SITE_URL || 'https://crackers.org.in').replace(/\/$/, '');

/**
 * Calls the website's /api routes (things the database can't do alone: password lock-out, rate limits,
 * WhatsApp). Sends the signed-in user's token when there is one.
 */
export async function api<T>(path: string, body: unknown): Promise<{ status: number; data: T }> {
  const { data: s } = await supabase.auth.getSession();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (s.session) headers.Authorization = `Bearer ${s.session.access_token}`;
  try {
    const res = await fetch(`${SITE}${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
    return { status: res.status, data: (await res.json().catch(() => ({}))) as T };
  } catch {
    return { status: 0, data: { error: 'No internet connection. Try again.' } as T };
  }
}
