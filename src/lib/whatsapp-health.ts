import 'server-only';
import { cache } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { GRAPH, metaError, whatsappMode } from '@/lib/whatsapp';
import { overall, type HealthCheck } from '@/lib/whatsapp-core';

export interface WhatsappHealth {
  ok: boolean | null;
  checks: HealthCheck[];
  checked_at: string | null;
  last_webhook_at: string | null;
  manual_test_ok: boolean | null;
  manual_test_at: string | null;
}

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

/** Message counts that show whether the queue is moving. Works with any client that can read notifications. */
async function queueCounts(db: SupabaseClient) {
  const head = { count: 'exact' as const, head: true };
  const [stuck, oldManual, failed, undelivered] = await Promise.all([
    db.from('notifications').select('id', head).eq('status', 'queued').lt('created_at', ago(15)),
    db.from('notifications').select('id', head).eq('status', 'queued').lt('created_at', ago(120)),
    db.from('notifications').select('id', head).eq('status', 'failed').gte('created_at', ago(24 * 60)),
    db
      .from('notifications')
      .select('id', head)
      .eq('status', 'sent')
      .not('wa_message_id', 'is', null)
      .is('delivered_at', null)
      .is('read_at', null)
      .lt('sent_at', ago(60))
      .gte('sent_at', ago(24 * 60)),
  ]);
  return { stuck: stuck.count ?? 0, oldManual: oldManual.count ?? 0, failed: failed.count ?? 0, undelivered: undelivered.count ?? 0 };
}

async function graph(path: string) {
  const res = await fetch(`${GRAPH}/${path}`, {
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_CLOUD_TOKEN}` },
    signal: AbortSignal.timeout(10_000),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(await metaError(res));
  return res.json();
}
const say = (e: unknown) => (e instanceof Error && e.message.startsWith('Meta error') ? e.message : 'No answer from Meta.');

/** Runs every check and saves the result. Sends no message and costs nothing. */
export async function runWhatsappHealth(): Promise<WhatsappHealth | null> {
  const db = createAdminClient();
  const { data: row } = await db.from('whatsapp_health').select('*').eq('id', 1).maybeSingle();
  if (!row) return null; // 0012 not run yet
  const q = await queueCounts(db);
  const checks: HealthCheck[] = [];
  const add = (key: string, label: string, state: HealthCheck['state'], detail: string) => checks.push({ key, label, state, detail });

  if (whatsappMode() === 'manual') {
    add('mode', 'Sending mode', 'info', 'Manual: nothing is sent automatically. An admin sends each message from this page.');
    if (row.manual_test_ok === null) add('test', 'Test message', 'info', 'Not tested yet. Send yourself a test below.');
    else add('test', 'Test message', row.manual_test_ok ? 'ok' : 'bad', row.manual_test_ok ? 'Your last test arrived.' : 'Your last test did not arrive.');
    add('queue', 'Waiting messages', q.oldManual ? 'warn' : 'ok', q.oldManual ? `${q.oldManual} waiting over 2 hours to be sent by hand.` : 'Nothing has waited over 2 hours.');
  } else {
    const missing = ['WHATSAPP_CLOUD_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_BUSINESS_ACCOUNT_ID', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN'].filter((k) => !process.env[k]);
    const cannotSend = !process.env.WHATSAPP_CLOUD_TOKEN || !process.env.WHATSAPP_PHONE_NUMBER_ID;
    add('config', 'Settings', cannotSend ? 'bad' : missing.length ? 'warn' : 'ok', missing.length ? `Missing: ${missing.join(', ')}` : 'All settings are filled in.');

    if (!cannotSend) {
      try {
        const p = (await graph(`${process.env.WHATSAPP_PHONE_NUMBER_ID}?fields=display_phone_number,quality_rating,status`)) as {
          display_phone_number?: string;
          quality_rating?: string;
          status?: string;
        };
        const blocked = ['BANNED', 'RESTRICTED', 'FLAGGED', 'DISCONNECTED'].includes(p.status ?? '');
        const low = p.quality_rating === 'RED';
        add(
          'number',
          'WhatsApp number and access token',
          blocked ? 'bad' : low ? 'warn' : 'ok',
          `${p.display_phone_number ?? 'Number found'} · ${(p.status ?? 'status unknown').toLowerCase()} · quality ${(p.quality_rating ?? 'unknown').toLowerCase()}`,
        );
      } catch (e) {
        add('number', 'WhatsApp number and access token', 'bad', say(e));
      }
      if (process.env.WHATSAPP_BUSINESS_ACCOUNT_ID) {
        const name = process.env.WHATSAPP_TEMPLATE_NAME || 'order_update';
        const lang = process.env.WHATSAPP_TEMPLATE_LANG || 'en';
        try {
          const r = (await graph(`${process.env.WHATSAPP_BUSINESS_ACCOUNT_ID}/message_templates?name=${encodeURIComponent(name)}&fields=name,language,status&limit=50`)) as {
            data?: { name: string; language: string; status: string }[];
          };
          const tpl = r.data?.find((x) => x.name === name && x.language === lang);
          add('template', 'Message template', tpl?.status === 'APPROVED' ? 'ok' : 'bad', tpl ? `${name} (${lang}): ${tpl.status.toLowerCase()}` : `${name} (${lang}) was not found.`);
        } catch (e) {
          add('template', 'Message template', 'bad', say(e));
        }
      }
    }
    add(
      'webhook',
      'Delivery reports',
      row.last_webhook_at ? 'ok' : 'warn',
      row.last_webhook_at ? `Last report ${new Date(row.last_webhook_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}` : 'None received yet, so delivery can’t be confirmed. Set up the webhook.',
    );
    add('queue', 'Waiting messages', q.stuck ? 'bad' : 'ok', q.stuck ? `${q.stuck} stuck for over 15 minutes.` : 'Nothing is stuck.');
    add('failed', 'Failed in the last 24 hours', q.failed ? 'bad' : 'ok', q.failed ? `${q.failed} failed. See the Failed tab.` : 'None.');
    if (row.last_webhook_at) add('delivery', 'Sent but not delivered', q.undelivered ? 'warn' : 'ok', q.undelivered ? `${q.undelivered} not delivered after an hour (phone off or not on WhatsApp).` : 'None.');
  }

  const health = { ok: overall(checks), checks, checked_at: new Date().toISOString() };
  await db.from('whatsapp_health').update(health).eq('id', 1);
  return { ...row, ...health } as WhatsappHealth;
}

/** Last saved result, read with the admin's own session. */
export const getWhatsappHealth = cache(async () => {
  const { data } = await createClient().from('whatsapp_health').select('*').eq('id', 1).maybeSingle();
  return (data as WhatsappHealth | null) ?? null;
});

/** TEMPORARY (demo): set to false to show the WhatsApp banner on admin pages again. */
const HIDE_WHATSAPP_BANNER = true;

/** One line for the banner on every admin page, or null when all is well. */
export async function whatsappAlert() {
  // TEMPORARY (demo): see HIDE_WHATSAPP_BANNER above.
  if (HIDE_WHATSAPP_BANNER) return null;
  const [health, q] = await Promise.all([getWhatsappHealth(), queueCounts(createClient())]);
  if (whatsappMode() === 'manual') return q.oldManual ? `${q.oldManual} WhatsApp message${q.oldManual > 1 ? 's' : ''} waiting over 2 hours to be sent by hand.` : null;
  if (q.stuck) return `WhatsApp isn’t sending: ${q.stuck} message${q.stuck > 1 ? 's are' : ' is'} stuck.`;
  if (q.failed) return `${q.failed} WhatsApp message${q.failed > 1 ? 's' : ''} failed in the last 24 hours.`;
  if (health?.ok === false) return 'WhatsApp isn’t working. Open the status page to see which check failed.';
  if (!health?.checked_at || Date.parse(health.checked_at) < Date.now() - 26 * 3600_000) return 'WhatsApp hasn’t been checked in the last day.';
  return null;
}
