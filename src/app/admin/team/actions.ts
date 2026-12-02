'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getSession } from '@/lib/auth';
import { errMsg } from '@/lib/format';
import { flushWhatsappQueue } from '@/lib/whatsapp';
import { siteUrl } from '@/lib/bulk';
import { EMAIL_RE, toE164 } from '@/lib/validate';

async function owner() {
  const { profile } = await getSession();
  return profile?.role === 'admin' && profile.admin_level === 'owner';
}

/**
 * Give someone admin access by email or mobile. An existing login is reused;
 * a new email gets an invite to set a password, a new mobile can log in with OTP straight away.
 */
export async function addAdmin(identifier: string, level: 'owner' | 'staff', name: string) {
  if (!(await owner())) return { error: 'Only an owner can add admins.' };
  const id = identifier.trim().toLowerCase();
  const phone = toE164(id);
  if (!EMAIL_RE.test(id) && !phone) return { error: 'Enter an email address or a 10-digit mobile number.' };

  const admin = createAdminClient();
  const { data: found } = phone
    ? await admin.rpc('find_user_by_phone', { p_phone: phone })
    : await admin.rpc('find_user_by_email', { p_email: id });
  let userId = found as string | null;
  let invited = false;

  if (!userId) {
    if (phone) {
      const { data, error } = await admin.auth.admin.createUser({ phone: phone.slice(1), phone_confirm: true, user_metadata: { full_name: name.trim() } });
      if (error || !data.user) return { error: `Could not create the login${error ? `: ${error.message}` : ''}.` };
      userId = data.user.id;
    } else {
      const { data, error } = await admin.auth.admin.inviteUserByEmail(id, {
        data: { full_name: name.trim() },
        redirectTo: `${siteUrl()}/auth/confirm?next=/auth/set-password`,
      });
      if (error || !data.user) return { error: `Could not send the invite${error ? `: ${error.message}` : ''}. Check SMTP settings.` };
      userId = data.user.id;
      invited = true;
    }
  } else {
    const { data: seller } = await admin.from('sellers').select('shop_id').eq('user_id', userId).maybeSingle();
    if (seller) return { error: `That login is a seller (Shop ${seller.shop_id}). Use a separate email or mobile for admin work.` };
  }
  if (name.trim()) await admin.from('profiles').update({ full_name: name.trim() }).eq('id', userId).is('full_name', null);

  // Runs as the owner, so the database checks permission and logs it.
  const { error } = await createClient().rpc('admin_set_admin', { p_user_id: userId, p_level: level });
  if (error) return { error: errMsg(error) };
  revalidatePath('/admin/team');
  return { ok: true, invited };
}

export async function setAdminLevel(userId: string, level: 'owner' | 'staff' | null) {
  const { error } = await createClient().rpc('admin_set_admin', { p_user_id: userId, p_level: level });
  if (error) return { error: errMsg(error) };
  revalidatePath('/admin/team');
  return { ok: true };
}

/**
 * Owner sets an admin's mobile. It receives the code needed to reset that admin's password,
 * and becomes their mobile login. The old number (if any) is told on WhatsApp.
 */
export async function setAdminPhone(userId: string, digits: string) {
  if (!(await owner())) return { error: 'Only an owner can change admin mobiles.' };
  const phone = toE164(digits);
  if (!phone) return { error: 'Enter a 10-digit mobile number.' };
  const admin = createAdminClient();
  const { data: p } = await admin.from('profiles').select('role, phone, full_name').eq('id', userId).maybeSingle();
  if (p?.role !== 'admin') return { error: 'Not an admin.' };
  if (p.phone === phone) return { ok: true };
  const { error: aErr } = await admin.auth.admin.updateUserById(userId, { phone: phone.replace(/^\+/, ''), phone_confirm: true });
  if (aErr) return { error: 'Another login already uses that mobile.' };
  await admin.from('profiles').update({ phone }).eq('id', userId);
  if (p.phone) {
    await admin.rpc('queue_message', {
      p_phone: p.phone,
      p_name: p.full_name ?? 'Admin',
      p_text: `the mobile on your crackers.org.in admin login was changed to ••••${phone.slice(-4)}. If you didn't expect this, call the owner now.`,
    });
  }
  await createClient().rpc('log_activity', { p_action: 'admin.phone', p_target_type: 'admin', p_target_id: userId });
  await flushWhatsappQueue();
  revalidatePath('/admin/team');
  return { ok: true };
}
