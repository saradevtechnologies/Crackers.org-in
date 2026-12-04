import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { flushWhatsappQueue } from '@/lib/whatsapp';
import { siteUrl } from '@/lib/bulk';
import { EMAIL_RE, GSTIN_RE, MOBILE_RE, tenDigits } from '@/lib/validate';

export interface NewSellerInput {
  company_name: string;
  owner_name: string;
  mobile: string; // 10 digits; also their OTP login
  email: string; // optional; if given they also get an email invite to set a password
  gst_number: string;
  address: string;
  licence_number: string;
  licence_expiry: string;
  min_order: string;
  upi_id: string;
}

export const LICENCE_TYPES: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };

export type SellerUniqueField = 'email' | 'mobile' | 'gst_number' | 'licence_number';
const FIELD_LABEL: Record<SellerUniqueField, string> = {
  email: 'This email',
  mobile: 'This mobile number',
  gst_number: 'This GSTIN',
  licence_number: 'This licence number',
};

/** Escapes % and _ so an ilike match is an exact, case-insensitive comparison. */
const exactI = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Normalises a value the way it's stored, or returns '' when it isn't worth checking yet. */
export function normaliseSellerField(field: SellerUniqueField, value: string) {
  const v = value.trim();
  if (field === 'email') return EMAIL_RE.test(v.toLowerCase()) ? v.toLowerCase() : '';
  if (field === 'mobile') return MOBILE_RE.test(tenDigits(v)) ? `+91${tenDigits(v)}` : '';
  if (field === 'gst_number') return v.toUpperCase().replace(/\s/g, '');
  return v;
}

/**
 * Is this email / mobile / GSTIN / licence number already used by any shop (any status)?
 * Returns a message naming the shop, or null when it's free. Values must be normalised.
 */
export async function sellerFieldTaken(field: SellerUniqueField, value: string): Promise<string | null> {
  if (!value) return null;
  const admin = createAdminClient();
  let q = admin.from('sellers').select('shop_id, company_name, status').limit(1);
  if (field === 'email') q = q.ilike('email', exactI(value));
  else if (field === 'mobile') q = q.like('contact_phone', `%${value.slice(-10)}`);
  else if (field === 'gst_number') q = q.ilike('gst_number', exactI(value));
  else q = q.ilike('licence_number', exactI(value));
  const { data, error } = await q;
  if (error) throw new Error('Duplicate check failed');
  const s = data?.[0];
  if (!s) return null;
  const status = s.status === 'approved' ? '' : ` (${s.status})`;
  return `${FIELD_LABEL[field]} is already used by ${s.company_name}, Shop ${s.shop_id}${status}.`;
}

/** Trims and normalises the form values the way they're stored. */
export function cleanSellerInput(raw: NewSellerInput) {
  return {
    ...raw,
    company_name: raw.company_name.trim(),
    owner_name: raw.owner_name.trim(),
    mobile: tenDigits(raw.mobile),
    email: raw.email.trim().toLowerCase(),
    gst_number: raw.gst_number.trim().toUpperCase().replace(/\s/g, ''),
    address: raw.address.trim(),
    licence_number: raw.licence_number.trim(),
  };
}

export type SellerInputProblem = 'fill' | 'mobile' | 'email' | 'emailRequired' | 'gst' | 'licDate' | 'min' | 'licFile' | 'licType';

/** The first problem with a shop form (admin Add seller and public registration share these rules), or null. */
export function sellerInputProblem(v: ReturnType<typeof cleanSellerInput>, licence: Blob | null, opts: { emailRequired?: boolean } = {}): SellerInputProblem | null {
  if (!v.company_name || !v.owner_name || !v.address || !v.licence_number) return 'fill';
  if (!MOBILE_RE.test(v.mobile)) return 'mobile';
  if (opts.emailRequired && !v.email) return 'emailRequired';
  if (v.email && !EMAIL_RE.test(v.email)) return 'email';
  if (!GSTIN_RE.test(v.gst_number)) return 'gst';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.licence_expiry) || new Date(v.licence_expiry) <= new Date()) return 'licDate';
  if (!(sellerMinOrder(v.min_order) >= 0)) return 'min';
  if (!licence || !licence.size) return 'licFile';
  if (!LICENCE_TYPES[licence.type] || licence.size > 5 * 1024 * 1024) return 'licType';
  return null;
}

export const sellerMinOrder = (v: string) => Number(String(v).replace(/,/g, '') || 0);

const ADMIN_PROBLEM: Record<SellerInputProblem, string> = {
  fill: 'Fill in shop name, owner, address and licence number.',
  mobile: 'Enter a 10-digit mobile number. The seller logs in with it.',
  emailRequired: 'Enter an email.',
  email: 'That email looks wrong. Leave it empty if the seller has none.',
  gst: 'GSTIN has 15 letters and numbers, like 33ABCDE1234F1Z5.',
  licDate: 'The licence must be valid after today.',
  min: 'Minimum order must be 0 or more.',
  licFile: 'Upload the licence copy.',
  licType: 'Licence must be a PDF, JPG or PNG under 5 MB.',
};

/**
 * Admin adds a seller who is approved straight away.
 * Login: always the mobile number (SMS OTP); plus an email invite to set a password when an email is given.
 * An existing login with the same mobile or email is reused, never duplicated.
 */
export async function createSellerByAdmin(raw: NewSellerInput, licence: Blob | null, note = 'Added by admin') {
  const v = cleanSellerInput(raw);
  const problem = sellerInputProblem(v, licence);
  if (problem || !licence) return { error: ADMIN_PROBLEM[problem ?? 'licFile'] };
  const minOrder = sellerMinOrder(v.min_order);

  const admin = createAdminClient();
  const phone = `+91${v.mobile}`;

  // No two shops may share an email, mobile, GSTIN or licence number.
  const taken = await Promise.all([
    sellerFieldTaken('mobile', phone),
    v.email ? sellerFieldTaken('email', v.email) : Promise.resolve(null),
    sellerFieldTaken('gst_number', v.gst_number),
    sellerFieldTaken('licence_number', v.licence_number),
  ]);
  const clash = taken.find(Boolean);
  if (clash) return { error: clash };

  // Reuse an existing login if the mobile or email already has one.
  const [{ data: byPhone }, { data: byEmail }] = await Promise.all([
    admin.rpc('find_user_by_phone', { p_phone: phone }),
    v.email ? admin.rpc('find_user_by_email', { p_email: v.email }) : Promise.resolve({ data: null }),
  ]);
  if (byPhone && byEmail && byPhone !== byEmail) {
    return { error: 'This mobile and this email belong to two different logins. Use the email of the mobile\'s login, or leave email empty.' };
  }
  let userId = (byPhone || byEmail) as string | null;
  let invited = false;

  if (userId) {
    const { data: existing } = await admin.from('sellers').select('shop_id').eq('user_id', userId).maybeSingle();
    if (existing) return { error: `This login already has a shop (Shop ${existing.shop_id}).` };
    const { data: prof } = await admin.from('profiles').select('role').eq('id', userId).maybeSingle();
    if (prof?.role === 'admin') return { error: 'That mobile or email belongs to an admin login. Use different details.' };
    // Make sure the login has both the phone (for OTP) and, if given, the email.
    const { data: u } = await admin.auth.admin.getUserById(userId);
    const patch: { phone?: string; phone_confirm?: boolean } = {};
    if (!u.user?.phone) Object.assign(patch, { phone: phone.slice(1), phone_confirm: true });
    if (Object.keys(patch).length) await admin.auth.admin.updateUserById(userId, patch);
    if (v.email && !u.user?.email) {
      const { error: eErr } = await admin.auth.admin.updateUserById(userId, { email: v.email });
      if (eErr) return { error: `Could not add the email to this login: ${eErr.message}` };
    }
    // Email them a set-up code and link so they can (re)set a password for the seller login.
    const loginEmail = u.user?.email || v.email;
    if (loginEmail) {
      const { error: rErr } = await admin.auth.resetPasswordForEmail(loginEmail, { redirectTo: `${siteUrl()}/auth/confirm` });
      invited = !rErr;
    }
  } else if (v.email) {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(v.email, {
      data: { full_name: v.owner_name, phone },
      redirectTo: `${siteUrl()}/auth/confirm?next=/auth/set-password`,
    });
    if (error || !data.user) return { error: `Could not send the invite email${error ? `: ${error.message}` : ''}. Check SMTP, or leave email empty.` };
    userId = data.user.id;
    invited = true;
    const { error: pErr } = await admin.auth.admin.updateUserById(userId, { phone: phone.slice(1), phone_confirm: true });
    if (pErr) return { error: 'The email invite was sent, but the mobile could not be added. Try again with the same details.' };
  } else {
    const { data, error } = await admin.auth.admin.createUser({ phone: phone.slice(1), phone_confirm: true, user_metadata: { full_name: v.owner_name } });
    if (error || !data.user) return { error: `Could not create the login${error ? `: ${error.message}` : ''}.` };
    userId = data.user.id;
  }

  // Licence copy, stored in the seller's own folder (owner + admins can read it).
  const path = `${userId}/licence-${Date.now()}.${LICENCE_TYPES[licence.type]}`;
  const up = await admin.storage.from('licences').upload(path, licence, { contentType: licence.type });
  if (up.error) return { error: 'Licence upload failed. Try again.' };

  const { data: shopId } = await admin.rpc('generate_shop_id');
  const { data: seller, error: sErr } = await admin
    .from('sellers')
    .insert({
      user_id: userId,
      shop_id: shopId as string,
      company_name: v.company_name,
      gst_number: v.gst_number,
      contact_phone: phone,
      email: v.email,
      address: v.address,
      licence_number: v.licence_number,
      licence_path: path,
      licence_expiry: v.licence_expiry,
      upi_id: v.upi_id.trim() || null,
      min_order: minOrder,
      status: 'approved',
      admin_note: note,
    })
    .select('id, shop_id')
    .single();
  if (sErr || !seller) return { error: 'Could not save the shop. Try again.' };

  await admin.from('profiles').update({ role: 'seller', full_name: v.owner_name, phone }).eq('id', userId).neq('role', 'admin');
  await admin.rpc('queue_message', {
    p_phone: phone,
    p_name: v.owner_name,
    p_text:
      `your shop ${seller.shop_id} (${v.company_name}) is ready on crackers.org.in. Log in at ${siteUrl()}/login with this mobile number` +
      (invited ? `, or set a password from the email we sent to ${v.email} (type the code in it at ${siteUrl()}/auth/code if the button doesn't work).` : '.'),
  });
  await flushWhatsappQueue();
  return { ok: true as const, sellerId: seller.id as string, shopId: seller.shop_id as string, invited };
}
