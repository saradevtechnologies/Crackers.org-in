'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { errMsg } from '@/lib/format';
import { flushWhatsappQueue } from '@/lib/whatsapp';
import type { SellerStatus } from '@/lib/types';
import { getSession } from '@/lib/auth';
import { approveApplication, resendInvite } from '@/lib/bulk';
import { createSellerByAdmin, normaliseSellerField, sellerFieldTaken, type SellerUniqueField } from '@/lib/sellers-admin';
import { createAdminClient } from '@/lib/supabase/admin';
import { inr } from '@/lib/format';
import { safeHref } from '@/lib/hero';
import { limit } from '@/lib/rate-limit';
import { siteUrl } from '@/lib/bulk';

async function rpc(fn: string, args: Record<string, unknown>, paths: string[]) {
  const supabase = createClient();
  const { error } = await supabase.rpc(fn, args);
  if (error) return { error: errMsg(error) };
  await flushWhatsappQueue();
  paths.forEach((p) => revalidatePath(p, 'layout'));
  return { ok: true };
}

export async function confirmPayment(orderId: string) {
  return rpc('admin_confirm_payment', { p_order_id: orderId }, ['/admin']);
}

export async function rejectPayment(orderId: string, reason: string) {
  if (!reason.trim()) return { error: 'Enter a reason for the customer.' };
  return rpc('admin_reject_payment', { p_order_id: orderId, p_reason: reason.trim() }, ['/admin']);
}

export async function setSellerStatus(sellerId: string, status: SellerStatus, note: string) {
  return rpc('admin_set_seller_status', { p_seller_id: sellerId, p_status: status, p_note: note || null }, ['/admin']);
}

// ---------- Bulk buyers ----------

/** Re-checks the caller is an admin before any service-role work. */
async function adminId() {
  const { user, profile } = await getSession();
  return user && profile?.role === 'admin' ? user.id : null;
}

export async function approveBulk(id: string) {
  const me = await adminId();
  if (!me) return { error: 'Not allowed.' };
  const r = await approveApplication(id, me);
  if (!r.ok) return { error: r.error };
  revalidatePath('/admin', 'layout');
  return { ok: true };
}

export async function resendBulkInvite(id: string) {
  const me = await adminId();
  if (!me) return { error: 'Not allowed.' };
  const r = await resendInvite(id);
  if (!r.ok) return { error: r.error };
  return { ok: true };
}

export async function rejectBulk(id: string, reason: string) {
  if (!reason.trim()) return { error: 'Choose or type a reason.' };
  return rpc('admin_reject_bulk_application', { p_id: id, p_reason: reason.trim() }, ['/admin']);
}

export async function setBulkStatus(id: string, status: 'approved' | 'suspended', note: string) {
  return rpc('admin_set_bulk_status', { p_id: id, p_status: status, p_note: note || null }, ['/admin']);
}

export async function addArea(kind: 'pincode' | 'state', value: string, reason: string) {
  const v = value.trim();
  if (kind === 'pincode' && !/^\d{6}$/.test(v)) return { error: 'Enter a 6-digit PIN code.' };
  if (!v) return { error: 'Enter a state name.' };
  const supabase = createClient();
  const { error } = await supabase.from('blocked_areas').insert({ kind, value: v, reason: reason.trim() || null });
  if (error) return { error: errMsg(error) };
  revalidatePath('/admin/areas');
  return { ok: true };
}

export async function removeArea(id: number) {
  const supabase = createClient();
  const { error } = await supabase.from('blocked_areas').delete().eq('id', id);
  if (error) return { error: errMsg(error) };
  revalidatePath('/admin/areas');
  return { ok: true };
}

export async function markNotification(id: number, status: 'sent' | 'queued') {
  const supabase = createClient();
  const { error } = await supabase
    .from('notifications')
    .update(status === 'sent' ? { status, sent_at: new Date().toISOString() } : { status, sent_at: null, error: null, attempts: 0, wa_message_id: null, delivered_at: null, read_at: null })
    .eq('id', id);
  if (error) return { error: errMsg(error) };
  revalidatePath('/admin', 'layout');
  return { ok: true };
}

export async function sendQueuedNow() {
  await flushWhatsappQueue();
  revalidatePath('/admin', 'layout');
  return { ok: true };
}

export async function setProductActive(id: string, active: boolean) {
  const supabase = createClient();
  const { error } = await supabase.from('products').update({ active }).eq('id', id);
  if (error) return { error: errMsg(error) };
  revalidatePath('/admin/products');
  return { ok: true };
}

// ---------- Home page hero slides ----------

export interface HeroSlideInput {
  badge: string;
  title: string;
  subtitle: string;
  offer: string;
  primary_label: string;
  primary_href: string;
  secondary_label: string;
  secondary_href: string;
  image_url: string;
  active: boolean;
}

function heroRevalidate() {
  revalidatePath('/admin/hero');
  revalidatePath('/');
}

export async function saveHeroSlide(id: string | null, input: HeroSlideInput) {
  const clean = (s: string) => s.trim() || null;
  const row = {
    badge: clean(input.badge),
    title: input.title.trim(),
    subtitle: clean(input.subtitle),
    offer: clean(input.offer),
    primary_label: clean(input.primary_label),
    primary_href: clean(input.primary_href),
    secondary_label: clean(input.secondary_label),
    secondary_href: clean(input.secondary_href),
    image_url: clean(input.image_url),
    active: input.active,
    updated_at: new Date().toISOString(),
  };
  if (!row.title) return { error: 'Enter a heading for the slide.' };
  for (const [label, href] of [
    ['Button 1', row.primary_href],
    ['Button 2', row.secondary_href],
    ['Background image', row.image_url],
  ] as const) {
    if (href && !safeHref(href)) return { error: `${label} link must start with / or https://` };
  }
  if (row.primary_label && !row.primary_href) return { error: 'Add a link for button 1, or clear its name.' };
  if (row.secondary_label && !row.secondary_href) return { error: 'Add a link for button 2, or clear its name.' };

  const supabase = createClient();
  if (id) {
    const { error } = await supabase.from('hero_slides').update(row).eq('id', id);
    if (error) return { error: errMsg(error) };
  } else {
    const { data: last } = await supabase.from('hero_slides').select('sort').order('sort', { ascending: false }).limit(1).maybeSingle();
    const { error } = await supabase.from('hero_slides').insert({ ...row, sort: (last?.sort ?? 0) + 1 });
    if (error) return { error: errMsg(error) };
  }
  heroRevalidate();
  return { ok: true };
}

export async function deleteHeroSlide(id: string) {
  const supabase = createClient();
  const { error } = await supabase.from('hero_slides').delete().eq('id', id);
  if (error) return { error: errMsg(error) };
  heroRevalidate();
  return { ok: true };
}

export async function setHeroSlideActive(id: string, active: boolean) {
  const supabase = createClient();
  const { error } = await supabase.from('hero_slides').update({ active }).eq('id', id);
  if (error) return { error: errMsg(error) };
  heroRevalidate();
  return { ok: true };
}

/** Swaps a slide with its neighbour. Renumbers all slides so equal sort values can't get stuck. */
export async function moveHeroSlide(id: string, dir: -1 | 1) {
  const supabase = createClient();
  const { data, error } = await supabase.from('hero_slides').select('id').order('sort').order('created_at');
  if (error) return { error: errMsg(error) };
  const ids = (data ?? []).map((r) => r.id as string);
  const i = ids.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return { ok: true };
  [ids[i], ids[j]] = [ids[j], ids[i]];
  const results = await Promise.all(ids.map((sid, k) => supabase.from('hero_slides').update({ sort: k + 1 }).eq('id', sid)));
  const failed = results.find((r) => r.error);
  if (failed?.error) return { error: errMsg(failed.error) };
  heroRevalidate();
  return { ok: true };
}

// ---------- Sellers (admin-created) ----------

/** Removes every file in a login's folder of a storage bucket (licences, product photos). */
async function removeUserFolder(bucket: string, userId: string) {
  const store = createAdminClient().storage.from(bucket);
  const { data } = await store.list(userId, { limit: 1000 });
  const paths = (data ?? []).filter((f) => f.name).map((f) => `${userId}/${f.name}`);
  if (paths.length) await store.remove(paths);
}

/**
 * Owners: delete a seller completely (meant for test shops). The database refuses shops with orders,
 * invoices or payouts. Removes the shop, its products, its files and, unless it's also an admin's
 * login or a customer's with orders, the login itself, so the email and mobile can be used again.
 */
export async function deleteSellerCompletely(sellerId: string, confirm: string, reason: string) {
  const supabase = createClient();
  const { data, error } = await supabase.rpc('admin_delete_seller', { p_seller_id: sellerId, p_confirm: confirm, p_reason: reason });
  if (error) return { error: errMsg(error) };
  const r = data as { user_id: string; remove_login: boolean; shop_id: string };

  // Files first, then the login (deleting the login also removes its profile).
  await Promise.all([removeUserFolder('licences', r.user_id), removeUserFolder('product-images', r.user_id)]).catch(() => null);
  if (r.remove_login) {
    const { error: dErr } = await createAdminClient().auth.admin.deleteUser(r.user_id);
    if (dErr) {
      revalidatePath('/admin', 'layout');
      return { error: `Shop ${r.shop_id} was deleted, but its login could not be removed: ${dErr.message}` };
    }
  }
  revalidatePath('/admin', 'layout');
  return { ok: true as const, shopId: r.shop_id };
}

/** Live check on the Add seller form: is this email / mobile / GSTIN / licence number already used by a shop? */
export async function checkSellerField(field: SellerUniqueField, value: string) {
  if (!(await adminId())) return { error: null };
  if (!['email', 'mobile', 'gst_number', 'licence_number'].includes(field)) return { error: null };
  const v = normaliseSellerField(field, String(value ?? '').slice(0, 200));
  try {
    return { error: await sellerFieldTaken(field, v) };
  } catch {
    return { error: null };
  }
}

export async function addSeller(form: FormData) {
  const me = await adminId();
  if (!me) return { error: 'Not allowed.' };
  const g = (k: string) => String(form.get(k) ?? '');
  const file = form.get('licence');
  const r = await createSellerByAdmin(
    {
      company_name: g('company_name'),
      owner_name: g('owner_name'),
      mobile: g('mobile'),
      email: g('email'),
      gst_number: g('gst_number'),
      address: g('address'),
      licence_number: g('licence_number'),
      licence_expiry: g('licence_expiry'),
      min_order: g('min_order'),
      upi_id: g('upi_id'),
    },
    file instanceof File ? file : null,
  );
  if ('error' in r) return { error: r.error };
  await createClient().rpc('log_activity', {
    p_action: 'seller.create',
    p_target_type: 'seller',
    p_target_id: r.sellerId,
    p_details: { shop_id: r.shopId, invited: r.invited },
  });
  revalidatePath('/admin', 'layout');
  return { ok: true, sellerId: r.sellerId, shopId: r.shopId, invited: r.invited };
}

export async function setSellerCommission(sellerId: string, percent: string) {
  const p = percent.trim() === '' ? null : Number(percent);
  if (p !== null && !(p >= 0 && p <= 100)) return { error: 'Enter a commission from 0 to 100, or leave it empty for the default.' };
  return rpc('admin_set_seller_commission', { p_seller_id: sellerId, p_percent: p }, ['/admin/sellers']);
}

/** WhatsApp reminder to a shop about one late order part. */
export async function nudgeShop(subOrderId: string) {
  const me = await adminId();
  if (!me) return { error: 'Not allowed.' };
  const supabase = createClient();
  const { data: s } = await supabase
    .from('sub_orders')
    .select('id, status, shop_id, seller_id, orders!inner(order_no)')
    .eq('id', subOrderId)
    .maybeSingle();
  if (!s) return { error: 'Order not found.' };
  const { data: seller } = await supabase.from('sellers').select('contact_phone, company_name').eq('id', s.seller_id).single();
  const orderNo = (s.orders as unknown as { order_no: string }).order_no;
  const text =
    s.status === 'dispatched'
      ? `order ${orderNo} is still not collected. Please check with the transport office and update the delivery.`
      : `order ${orderNo} is paid and waiting. Please pack and dispatch it today, and add the LR number in your seller panel.`;
  const admin = createAdminClient();
  await admin.rpc('queue_message', { p_phone: seller?.contact_phone, p_name: seller?.company_name, p_text: text });
  await supabase.rpc('log_activity', { p_action: 'shop.nudge', p_target_type: 'sub_order', p_target_id: subOrderId });
  await flushWhatsappQueue();
  revalidatePath('/admin', 'layout');
  return { ok: true };
}

// ---------- Delivery (0020) ----------
/** Confirm a dispatched parcel after checking with the customer or lorry office. Reason required; logged. */
export async function confirmDelivery(subOrderId: string, reason: string) {
  if (!reason.trim()) return { error: 'Say how you checked, e.g. "Customer confirmed on call".' };
  return rpc('admin_confirm_delivery', { p_sub_id: subOrderId, p_reason: reason.trim() }, ['/admin']);
}

/** New QR (the old label stops working), optionally a new handover code. The shop is told to reprint. Logged. */
export async function regenerateLabel(subOrderId: string, newCode: boolean) {
  return rpc('admin_regenerate_label', { p_sub_id: subOrderId, p_new_code: newCode }, ['/admin']);
}

/** Close a delivery problem (releases the payout hold). Logged. */
export async function resolveIssue(subOrderId: string, note: string) {
  if (!note.trim()) return { error: 'Say how it was resolved.' };
  return rpc('admin_resolve_issue', { p_sub_id: subOrderId, p_note: note.trim() }, ['/admin']);
}

/** WhatsApp reminder to a customer who placed an order but hasn't paid. */
export async function remindUnpaid(orderId: string) {
  const me = await adminId();
  if (!me) return { error: 'Not allowed.' };
  const supabase = createClient();
  const { data: o } = await supabase.from('orders').select('id, order_no, total, status').eq('id', orderId).maybeSingle();
  if (!o || o.status !== 'payment_pending') return { error: 'This order is not waiting for payment.' };
  const site = (process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/$/, '');
  await createAdminClient().rpc('queue_notification', {
    p_order_id: o.id,
    p_text: `is waiting for payment of ${inr(o.total)}. Pay and enter the UTR here: ${site}/orders/${o.id}`,
  });
  await supabase.rpc('log_activity', { p_action: 'payment.remind', p_target_type: 'order', p_target_id: orderId });
  await flushWhatsappQueue();
  revalidatePath('/admin/payments');
  return { ok: true };
}

export async function markRefunded(id: string, reference: string) {
  if (!reference.trim()) return { error: 'Enter the refund UTR or reference.' };
  return rpc('admin_mark_refunded', { p_id: id, p_reference: reference.trim() }, ['/admin']);
}

// ---------- Payouts (owner only; also enforced in the database) ----------

export async function createPayouts() {
  const supabase = createClient();
  const { data, error } = await supabase.rpc('admin_create_payouts', { p_until: new Date().toISOString() });
  if (error) return { error: errMsg(error) };
  revalidatePath('/admin/payouts');
  return { ok: true, count: data as number };
}

export async function markPayoutPaid(id: string, utr: string) {
  if (!utr.trim()) return { error: 'Enter the UTR / reference of your transfer.' };
  return rpc('admin_mark_payout_paid', { p_id: id, p_utr: utr.trim() }, ['/admin/payouts']);
}

export async function deletePayout(id: string) {
  return rpc('admin_delete_payout', { p_id: id }, ['/admin/payouts']);
}

// ---------- Payments inbox ----------

/** Bulk confirm: each order is confirmed separately, so one failure never blocks the others. */
export async function confirmPayments(ids: string[]) {
  const me = await adminId();
  if (!me) return { done: [] as string[], failed: ids.map((id) => ({ id, error: 'Not allowed.' })) };
  const supabase = createClient();
  const done: string[] = [];
  const failed: { id: string; error: string }[] = [];
  for (const id of ids.slice(0, 100)) {
    const { error } = await supabase.rpc('admin_confirm_payment', { p_order_id: id });
    if (error) failed.push({ id, error: errMsg(error) });
    else done.push(id);
  }
  await flushWhatsappQueue();
  revalidatePath('/admin', 'layout');
  return { done, failed };
}

/** Short-lived link to a payment screenshot / receipt, fetched only when the admin opens that payment. */
export async function getProofUrl(orderId: string) {
  const supabase = createClient();
  const { data: o } = await supabase.from('orders').select('proof_path').eq('id', orderId).maybeSingle();
  if (!o?.proof_path) return null;
  const { data } = await supabase.storage.from('payment-proofs').createSignedUrl(o.proof_path, 900);
  return data?.signedUrl ?? null;
}

// ---------- Seller login help ----------

async function sellerLoginTarget(sellerId: string) {
  const me = await adminId();
  if (!me) return { error: 'Not allowed.' } as const;
  const admin = createAdminClient();
  const { data: s } = await admin.from('sellers').select('id, user_id, shop_id, company_name, contact_phone').eq('id', sellerId).maybeSingle();
  if (!s) return { error: 'Seller not found.' } as const;
  const { data: u } = await admin.auth.admin.getUserById(s.user_id as string);
  const email = u.user?.email ?? null;
  if (!email) return { error: 'This seller has no email login. They log in with their mobile number (OTP).' } as const;
  const rl = await limit([{ key: `seller_login_help:${s.id}`, max: 5, windowSec: 3600 }]);
  if (!rl.ok) return { error: 'Sent several times in the last hour. Ask the seller to check spam, or try later.' } as const;
  return { admin, s, email } as const;
}

/** Emails the seller a fresh code + button to set a password. Replaces any older email. */
export async function emailSellerLoginCode(sellerId: string) {
  const r = await sellerLoginTarget(sellerId);
  if ('error' in r) return { error: r.error };
  const { error } = await r.admin.auth.resetPasswordForEmail(r.email, { redirectTo: `${siteUrl()}/auth/confirm` });
  if (error) return { error: `The email could not be sent: ${error.message}. Check SMTP in Supabase.` };
  await createClient().rpc('log_activity', { p_action: 'seller.login_email', p_target_type: 'seller', p_target_id: r.s.id });
  return { ok: true };
}

/**
 * Sends a one-time "set your password" link to the seller's registered WhatsApp number.
 * Useful when emails land in spam. The link works once, for 1 hour, and cancels older email links.
 */
export async function whatsappSellerSetupLink(sellerId: string) {
  const r = await sellerLoginTarget(sellerId);
  if ('error' in r) return { error: r.error };
  if (!r.s.contact_phone) return { error: 'This shop has no mobile number.' };
  const { data, error } = await r.admin.auth.admin.generateLink({ type: 'recovery', email: r.email });
  const hashed = data?.properties?.hashed_token;
  if (error || !hashed) return { error: 'Could not create the link. Try again.' };
  const link = `${siteUrl()}/auth/confirm?token_hash=${encodeURIComponent(hashed)}&type=recovery`;
  await r.admin.rpc('queue_message', {
    p_phone: r.s.contact_phone,
    p_name: r.s.company_name,
    p_text: `set your crackers.org.in password for Shop ${r.s.shop_id} here (works once, for 1 hour): ${link}`,
  });
  await createClient().rpc('log_activity', { p_action: 'seller.login_whatsapp', p_target_type: 'seller', p_target_id: r.s.id });
  await flushWhatsappQueue();
  return { ok: true };
}

// ---------- Payout account changes and shop phone ----------

/** Owner only (checked in the database). Approving copies the new account onto the shop. */
export async function decidePayoutChange(id: string, approve: boolean, note: string) {
  return rpc('admin_decide_payout_change', { p_id: id, p_approve: approve, p_note: note || null }, ['/admin']);
}

/**
 * Admin changes a shop's mobile everywhere: WhatsApp alerts, the mobile login (OTP) and the number
 * that gets password-reset codes. The old number is told on WhatsApp.
 */
export async function setSellerPhone(sellerId: string, phone: string) {
  const me = await adminId();
  if (!me) return { error: 'Not allowed.' };
  const supabase = createClient();
  const { error } = await supabase.rpc('admin_set_seller_phone', { p_seller_id: sellerId, p_phone: phone });
  if (error) return { error: errMsg(error) };
  const admin = createAdminClient();
  const { data: s } = await admin.from('sellers').select('user_id, contact_phone').eq('id', sellerId).single();
  let warning: string | undefined;
  if (s) {
    await admin.from('profiles').update({ phone: s.contact_phone }).eq('id', s.user_id);
    const { error: aErr } = await admin.auth.admin.updateUserById(s.user_id as string, {
      phone: String(s.contact_phone).replace(/^\+/, ''),
      phone_confirm: true,
    });
    if (aErr) warning = 'WhatsApp number changed, but the mobile login could not be moved (another login already uses that number).';
  }
  await flushWhatsappQueue();
  revalidatePath('/admin', 'layout');
  return warning ? { error: warning } : { ok: true };
}
