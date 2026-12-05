'use server';

import { createClient } from '@/lib/supabase/server';
import { getLang } from '@/lib/i18n';
import { t, waitText } from '@/lib/copy';
import { clientIp, limit } from '@/lib/rate-limit';
import { MOBILE_RE, tenDigits } from '@/lib/validate';

/** Contact form. Saved with the visitor's own session (RLS: anyone may insert, only admins read). */
export async function sendContactMessage(input: { name: string; phone: string; message: string; website?: string }) {
  const lang = getLang();
  // Hidden "website" field: only bots fill it. Pretend it worked.
  if (input.website) return { ok: true as const };

  const name = String(input.name ?? '').trim().slice(0, 80);
  const ten = tenDigits(String(input.phone ?? ''));
  const message = String(input.message ?? '').trim().slice(0, 2000);
  if (name.length < 2) return { error: t('ct.errName', lang) };
  if (!MOBILE_RE.test(ten)) return { error: t('ct.errPhone', lang) };
  if (message.length < 5) return { error: t('ct.errMessage', lang) };

  const rl = await limit([
    { key: `contact_ip:${clientIp()}`, max: 5, windowSec: 3600 },
    { key: `contact_phone:${ten}`, max: 3, windowSec: 3600 },
  ]);
  if (!rl.ok) return { error: t('code.limit', lang, { wait: waitText(rl.retryAfter, lang) }) };

  const { error } = await createClient().from('contact_messages').insert({ name, phone: `+91${ten}`, message });
  if (error) return { error: t('ct.errSave', lang) };
  return { ok: true as const };
}
