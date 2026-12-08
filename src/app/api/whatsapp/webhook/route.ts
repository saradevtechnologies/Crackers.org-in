import { createAdminClient } from '@/lib/supabase/admin';
import { validSignature } from '@/lib/whatsapp-core';
import { parseDeliveryReply } from '@/lib/delivery-core';
import { flushWhatsappQueue } from '@/lib/whatsapp';
import { limit } from '@/lib/rate-limit';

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

/** A customer's message to us (0020: "DELIVERED ORD-10023" / "PROBLEM ORD-10023", typed or a quick-reply button). */
interface Inbound {
  from?: string;
  type?: string;
  text?: { body?: string };
  button?: { text?: string; payload?: string };
  interactive?: { button_reply?: { title?: string; id?: string } };
}

function inboundText(m: Inbound) {
  return m.text?.body ?? m.button?.payload ?? m.button?.text ?? m.interactive?.button_reply?.id ?? m.interactive?.button_reply?.title ?? null;
}

/**
 * Delivery reports (delivered, read or failed for each message we sent) and customer replies.
 * Replies only act when they come from the order's own phone number; the database checks that.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!validSignature(raw, req.headers.get('x-hub-signature-256'), process.env.WHATSAPP_APP_SECRET)) {
    return new Response('Forbidden', { status: 403 });
  }
  let body: { entry?: { changes?: { value?: { statuses?: Status[]; messages?: Inbound[] } }[] }[] };
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response('Bad request', { status: 400 });
  }
  const changes = (body.entry ?? []).flatMap((e) => e.changes ?? []);
  const statuses = changes.flatMap((c) => c.value?.statuses ?? []);
  const messages = changes.flatMap((c) => c.value?.messages ?? []);
  const db = createAdminClient();

  let replied = 0;
  for (const m of messages) {
    const reply = parseDeliveryReply(inboundText(m));
    if (!reply || !m.from) continue; // anything else is for a person to read in WhatsApp
    const ok = await limit([{ key: `wareply:${m.from}`, max: 10, windowSec: 3600 }]);
    if (!ok.ok) continue;
    const { error } = await db.rpc('customer_reply', { p_phone: m.from, p_order_no: reply.orderNo, p_action: reply.action });
    if (error) return new Response('Try again', { status: 500 }); // Meta retries
    replied++;
  }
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
  if (replied) await flushWhatsappQueue().catch(() => null);
  if (statuses.length || messages.length) await db.from('whatsapp_health').update({ last_webhook_at: new Date().toISOString() }).eq('id', 1);
  return new Response('ok');
}
