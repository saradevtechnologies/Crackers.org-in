import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { templateParam, waDigits } from '@/lib/whatsapp-core';

export { waLink } from '@/lib/whatsapp-core';

export const GRAPH = `https://graph.facebook.com/${process.env.WHATSAPP_GRAPH_VERSION || 'v23.0'}`;
const MAX_ATTEMPTS = 3;

export function whatsappMode(): 'manual' | 'cloud' {
  return process.env.WHATSAPP_MODE === 'cloud' ? 'cloud' : 'manual';
}

/** Meta's error as short text, without the request (which has the phone number). */
export async function metaError(res: Response) {
  const j = (await res.json().catch(() => null)) as { error?: { code?: number; message?: string } } | null;
  return j?.error ? `Meta error ${j.error.code ?? res.status}: ${j.error.message ?? ''}`.slice(0, 400) : `Meta error ${res.status}`;
}

/**
 * Send queued notifications through the WhatsApp Cloud API.
 * In manual mode this does nothing: admins send them from the outbox.
 * Each message is claimed first, so two runs at once never send it twice.
 * Never throws: a message problem must not fail an order.
 */
export async function flushWhatsappQueue() {
  if (whatsappMode() !== 'cloud') return;
  const token = process.env.WHATSAPP_CLOUD_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId || !process.env.SUPABASE_SERVICE_ROLE_KEY) return;

  try {
    const db = createAdminClient();
    await db
      .from('notifications')
      .update({ status: 'failed', error: 'Sending was interrupted. It may have been sent: check before retrying.' })
      .eq('status', 'sending')
      .lt('claimed_at', new Date(Date.now() - 10 * 60_000).toISOString());

    const { data: queued } = await db
      .from('notifications')
      .select('id, to_phone, template_params, attempts')
      .eq('status', 'queued')
      .order('id')
      .limit(50);

    for (const n of queued ?? []) {
      const attempts = (n.attempts ?? 0) + 1;
      const { data: claimed } = await db
        .from('notifications')
        .update({ status: 'sending', claimed_at: new Date().toISOString(), attempts })
        .eq('id', n.id)
        .eq('status', 'queued')
        .select('id');
      if (!claimed?.length) continue;

      const params = (n.template_params as unknown[] | null) ?? [];
      let patch: Record<string, unknown>;
      try {
        const res = await fetch(`${GRAPH}/${phoneId}/messages`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(10_000),
          cache: 'no-store',
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: waDigits(String(n.to_phone)),
            type: 'template',
            template: {
              name: process.env.WHATSAPP_TEMPLATE_NAME || 'order_update',
              language: { code: process.env.WHATSAPP_TEMPLATE_LANG || 'en' },
              components: [{ type: 'body', parameters: params.map((p) => ({ type: 'text', text: templateParam(p) })) }],
            },
          }),
        });
        if (res.ok) {
          const j = (await res.json().catch(() => null)) as { messages?: { id?: string }[] } | null;
          patch = { status: 'sent', sent_at: new Date().toISOString(), error: null, wa_message_id: j?.messages?.[0]?.id ?? null };
        } else {
          const temporary = res.status === 429 || res.status >= 500;
          patch = { status: temporary && attempts < MAX_ATTEMPTS ? 'queued' : 'failed', error: await metaError(res) };
        }
      } catch {
        patch = { status: 'failed', error: 'No answer from WhatsApp. It may have been sent: check before retrying.' };
      }
      await db.from('notifications').update(patch).eq('id', n.id);
    }
  } catch {
    console.error('[whatsapp] queue run failed');
  }
}
