import { createAdminClient } from '@/lib/supabase/admin';
import { validSignature } from '@/lib/whatsapp-core';

export const dynamic = 'force-dynamic';

/** Meta calls this once when the webhook is set up. */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const want = process.env.WHATSAPP_VERIFY_TOKEN;
  if (want && p.get('hub.mode') === 'subscribe' && p.get('hub.verify_token') === want) {
    return new Response(p.get('hub.challenge') ?? '', { headers: { 'Content-Type': 'text/plain' } });
  }
  return new Response('Forbidden', { status: 403 });
}

interface Status {
  id?: string;
  status?: string;
  timestamp?: string;
  errors?: { code?: number; title?: string }[];
}

/** Delivery reports: delivered, read or failed for each message we sent. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!validSignature(raw, req.headers.get('x-hub-signature-256'), process.env.WHATSAPP_APP_SECRET)) {
    return new Response('Forbidden', { status: 403 });
  }
  let body: { entry?: { changes?: { value?: { statuses?: Status[] } }[] }[] };
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response('Bad request', { status: 400 });
  }
  const statuses = (body.entry ?? []).flatMap((e) => e.changes ?? []).flatMap((c) => c.value?.statuses ?? []);
  const db = createAdminClient();
  for (const s of statuses) {
    if (!s.id) continue;
    const at = new Date(Number(s.timestamp) * 1000 || Date.now()).toISOString();
    const rows = db.from('notifications');
    let error = null;
    if (s.status === 'delivered') ({ error } = await rows.update({ delivered_at: at }).eq('wa_message_id', s.id).is('delivered_at', null));
    else if (s.status === 'read') ({ error } = await rows.update({ read_at: at }).eq('wa_message_id', s.id).is('read_at', null));
    else if (s.status === 'failed') {
      const e = s.errors?.[0];
      ({ error } = await rows
        .update({ status: 'failed', error: `Not delivered${e ? `: ${e.title ?? ''} (${e.code ?? ''})` : ''}`.slice(0, 400) })
        .eq('wa_message_id', s.id)
        .is('delivered_at', null));
    }
    if (error) return new Response('Try again', { status: 500 }); // Meta retries
  }
  if (statuses.length) await db.from('whatsapp_health').update({ last_webhook_at: new Date().toISOString() }).eq('id', 1);
  return new Response('ok');
}
