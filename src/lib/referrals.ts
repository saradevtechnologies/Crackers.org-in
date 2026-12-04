import 'server-only';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { createSellerByAdmin, normaliseSellerField, sellerFieldTaken, type SellerUniqueField } from '@/lib/sellers-admin';
import { siteUrl } from '@/lib/bulk';
import { sendEmail } from '@/lib/send-email';
import { flushWhatsappQueue } from '@/lib/whatsapp';
import { EMAIL_RE, GSTIN_RE, MOBILE_RE, tenDigits } from '@/lib/validate';

export type ReferralStatus = 'awaiting_consent' | 'pending' | 'approving' | 'approved' | 'rejected' | 'declined' | 'cancelled' | 'expired';

export interface Referral {
  id: string;
  referrer_id: string | null;
  company_name: string;
  owner_name: string;
  mobile: string;
  email: string;
  gst_number: string;
  address: string;
  licence_number: string;
  licence_expiry: string;
  licence_path: string | null;
  status: ReferralStatus;
  token_expires_at: string | null;
  consented_at: string | null;
  reject_reason: string | null;
  decided_at: string | null;
  seller_id: string | null;
  created_at: string;
}

export const OPEN: ReferralStatus[] = ['awaiting_consent', 'pending', 'approving'];
const DAY = 86400_000;
const TYPES: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
const TAKEN: Record<SellerUniqueField, string> = {
  email: 'This email is already registered.',
  mobile: 'This mobile number is already registered.',
  gst_number: 'This GSTIN is already registered.',
  licence_number: 'This licence number is already registered.',
};

const hash = (t: string) => createHash('sha256').update(t).digest('hex');
const newToken = () => {
  const token = randomBytes(32).toString('base64url');
  return { token, row: { token_hash: hash(token), token_expires_at: new Date(Date.now() + 7 * DAY).toISOString() } };
};

/** Already used by a shop, a waiting referral or (for the mobile) another login? Never says whose. */
export async function referralFieldTaken(field: SellerUniqueField, raw: string): Promise<string | null> {
  const v = normaliseSellerField(field, raw);
  if (!v) return null;
  if (await sellerFieldTaken(field, v)) return TAKEN[field];
  const admin = createAdminClient();
  const { data } = await admin.from('seller_referrals').select(field).in('status', OPEN).or(`status.neq.awaiting_consent,token_expires_at.gt.${new Date().toISOString()}`);
  const same = (data as Record<string, string>[] | null)?.some((r) => String(r[field]).toLowerCase() === v.toLowerCase());
  return same ? TAKEN[field] : null;
}

/**
 * The mobile must not belong to someone else's login. Without this, a referral with a stranger's mobile and
 * the referrer's own email could attach that email to the stranger's login on approval.
 */
async function loginClash(mobile: string, email: string): Promise<string | null> {
  const admin = createAdminClient();
  const [{ data: byPhone, error: e1 }, { data: byEmail, error: e2 }] = await Promise.all([
    admin.rpc('find_user_by_phone', { p_phone: mobile }),
    admin.rpc('find_user_by_email', { p_email: email }),
  ]);
  if (e1 || e2) throw new Error('Login check failed');
  if (byPhone && byPhone !== byEmail) return TAKEN.mobile;
  if (byEmail) {
    const [{ data: p }, { data: s }] = await Promise.all([
      admin.from('profiles').select('role').eq('id', byEmail).maybeSingle(),
      admin.from('sellers').select('id').eq('user_id', byEmail).maybeSingle(),
    ]);
    if (s || (p && p.role !== 'customer')) return TAKEN.email;
  }
  return null;
}

async function consentEmail(r: Pick<Referral, 'email' | 'owner_name' | 'company_name'>, referrer: string, token: string) {
  return sendEmail(
    { email: r.email, name: r.owner_name },
    `${referrer} referred ${r.company_name} to crackers.org.in`,
    [
      `Hi ${r.owner_name},`,
      `${referrer} has asked us to add your shop, ${r.company_name}, as a seller on crackers.org.in.`,
      'Nothing happens unless you agree. Open the link, check your details and choose Yes or No. After a Yes, our team checks your licence before your shop goes live.',
      'The link works for 7 days. If you did not expect this, choose No or ignore this email.',
    ],
    { label: 'Check the details', href: `${siteUrl()}/referral/${token}` },
  );
}

export interface ReferralInput {
  company_name: string;
  owner_name: string;
  mobile: string;
  email: string;
  gst_number: string;
  address: string;
  licence_number: string;
  licence_expiry: string;
}

export async function createReferral(referrer: { id: string; company_name: string }, raw: ReferralInput, licence: Blob | null) {
  const cut = (s: string, n: number) => s.trim().slice(0, n);
  const v = {
    company_name: cut(raw.company_name, 150),
    owner_name: cut(raw.owner_name, 100),
    mobile: `+91${tenDigits(raw.mobile)}`,
    email: cut(raw.email, 200).toLowerCase(),
    gst_number: raw.gst_number.trim().toUpperCase().replace(/\s/g, ''),
    address: cut(raw.address, 500),
    licence_number: cut(raw.licence_number, 100),
    licence_expiry: raw.licence_expiry,
  };
  if (!v.company_name || !v.owner_name || !v.address || !v.licence_number) return { error: 'Fill in shop name, owner, address and licence number.' };
  if (!MOBILE_RE.test(tenDigits(raw.mobile))) return { error: 'Enter a 10-digit mobile number.' };
  if (!EMAIL_RE.test(v.email)) return { error: 'Enter a valid email.' };
  if (!GSTIN_RE.test(v.gst_number)) return { error: 'GSTIN has 15 letters and numbers, like 33ABCDE1234F1Z5.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.licence_expiry) || !(new Date(v.licence_expiry) > new Date())) return { error: 'The licence must be valid after today.' };
  if (!licence || !licence.size) return { error: 'Upload the licence copy.' };
  if (!TYPES[licence.type] || licence.size > 5 * 1024 * 1024) return { error: 'Licence must be a PDF, JPG or PNG under 5 MB.' };

  for (const f of ['mobile', 'email', 'gst_number', 'licence_number'] as const) {
    const taken = await referralFieldTaken(f, v[f]);
    if (taken) return { error: taken };
  }
  const clash = await loginClash(v.mobile, v.email);
  if (clash) return { error: clash };

  const admin = createAdminClient();
  const id = randomUUID();
  const path = `referrals/${id}.${TYPES[licence.type]}`;
  const up = await admin.storage.from('licences').upload(path, licence, { contentType: licence.type });
  if (up.error) return { error: 'Licence upload failed. Try again.' };

  const { token, row } = newToken();
  const { error } = await admin.from('seller_referrals').insert({ id, referrer_id: referrer.id, ...v, licence_path: path, ...row });
  if (error) {
    await admin.storage.from('licences').remove([path]);
    if (error.code === '23505') return { error: 'A referral with these details is already waiting.' };
    if (error.code === 'P0001') return { error: error.message };
    return { error: 'Could not save the referral. Try again.' };
  }
  const emailed = await consentEmail(v, referrer.company_name, token);
  return { ok: true as const, emailed };
}

/** Referrer: send the confirmation email again (the old link stops working). */
export async function resendConsent(referrer: { id: string; company_name: string }, id: string) {
  const { token, row } = newToken();
  const { data } = await createAdminClient()
    .from('seller_referrals')
    .update(row)
    .eq('id', id)
    .eq('referrer_id', referrer.id)
    .eq('status', 'awaiting_consent')
    .select('email, owner_name, company_name')
    .maybeSingle();
  if (!data) return { error: 'This referral is no longer waiting for the shop.' };
  if (!(await consentEmail(data, referrer.company_name, token))) return { error: 'The email could not be sent. Try again later.' };
  return { ok: true as const };
}

async function removeLicence(path: string | null) {
  if (path) await createAdminClient().storage.from('licences').remove([path]);
}

export async function cancelReferral(referrerId: string, id: string) {
  const { data } = await createAdminClient()
    .from('seller_referrals')
    .update({ status: 'cancelled', token_hash: null })
    .eq('id', id)
    .eq('referrer_id', referrerId)
    .in('status', ['awaiting_consent', 'pending'])
    .select('licence_path')
    .maybeSingle();
  if (!data) return { error: 'This referral is already decided.' };
  await removeLicence(data.licence_path);
  return { ok: true as const };
}

/** The referral behind an email link, or null when the link is wrong, used or expired. */
export async function referralByToken(token: string): Promise<(Referral & { referrer: string }) | null> {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const { data } = await createAdminClient()
    .from('seller_referrals')
    .select('*, sellers!seller_referrals_referrer_id_fkey(company_name)')
    .eq('token_hash', hash(token))
    .eq('status', 'awaiting_consent')
    .gt('token_expires_at', new Date().toISOString())
    .maybeSingle();
  if (!data) return null;
  return { ...data, referrer: data.sellers?.company_name ?? 'A seller' };
}

export async function answerConsent(token: string, agree: boolean) {
  if (!/^[\w-]{43}$/.test(token)) return { error: 'This link is not valid.' };
  const now = new Date().toISOString();
  const { data } = await createAdminClient()
    .from('seller_referrals')
    .update(agree ? { status: 'pending', consented_at: now, token_hash: null } : { status: 'declined', decided_at: now, token_hash: null })
    .eq('token_hash', hash(token))
    .eq('status', 'awaiting_consent')
    .gt('token_expires_at', now)
    .select('licence_path')
    .maybeSingle();
  if (!data) return { error: 'This link has expired or was already used.' };
  if (!agree) await removeLicence(data.licence_path);
  return { ok: true as const };
}

async function tellReferrer(referrerId: string | null, company: string, approved: boolean) {
  if (!referrerId) return;
  const admin = createAdminClient();
  const { data: s } = await admin.from('sellers').select('contact_phone, company_name').eq('id', referrerId).maybeSingle();
  if (!s) return;
  await admin.rpc('queue_message', { p_phone: s.contact_phone, p_name: s.company_name, p_text: `the shop you referred (${company}) was ${approved ? 'approved. Thank you!' : 'not approved.'}` });
  await flushWhatsappQueue();
}

/** Admin approves: the shop and login are created and the invite email goes out. */
export async function approveReferral(id: string, adminId: string) {
  const admin = createAdminClient();
  // Claim it, so two admins (or a double click) can't create two shops. A claim older than 5 minutes can be retried.
  const stale = new Date(Date.now() - 5 * 60_000).toISOString();
  const { data } = await admin
    .from('seller_referrals')
    .update({ status: 'approving', decided_by: adminId, decided_at: new Date().toISOString() })
    .eq('id', id)
    .or(`status.eq.pending,and(status.eq.approving,decided_at.lt.${stale})`)
    .select('*')
    .maybeSingle();
  if (!data) return { error: 'This referral is not waiting for approval.' };
  const r = data as Referral;
  const back = async (error: string) => {
    await admin.from('seller_referrals').update({ status: 'pending', decided_by: null, decided_at: null }).eq('id', id);
    return { error };
  };

  try {
    const clash = await loginClash(r.mobile, r.email);
    if (clash) return back(clash);
    const file = r.licence_path ? await admin.storage.from('licences').download(r.licence_path) : null;
    if (!file?.data) return back('The licence copy could not be read.');
    const ext = r.licence_path!.split('.').pop();
    const type = Object.keys(TYPES).find((k) => TYPES[k] === ext) ?? '';
    const made = await createSellerByAdmin(
      { ...r, upi_id: '', min_order: '5000' },
      new Blob([await file.data.arrayBuffer()], { type }),
      'Referred by another seller',
    );
    if ('error' in made) return back(made.error ?? 'Could not create the shop.');
    await admin.from('seller_referrals').update({ status: 'approved', seller_id: made.sellerId, licence_path: null }).eq('id', id);
    await removeLicence(r.licence_path);
    await tellReferrer(r.referrer_id, r.company_name, true);
    return { ok: true as const, sellerId: made.sellerId, shopId: made.shopId, invited: made.invited };
  } catch {
    return back('Something went wrong. Check the sellers list before trying again.');
  }
}

export async function rejectReferral(id: string, adminId: string, reason: string) {
  const { data } = await createAdminClient()
    .from('seller_referrals')
    .update({ status: 'rejected', reject_reason: reason.slice(0, 500), decided_by: adminId, decided_at: new Date().toISOString(), token_hash: null })
    .eq('id', id)
    .in('status', ['pending', 'awaiting_consent'])
    .select('*')
    .maybeSingle();
  if (!data) return { error: 'This referral is not waiting for approval.' };
  const r = data as Referral;
  await removeLicence(r.licence_path);
  // Only write to the new shop if it agreed in the first place.
  const emailed = r.consented_at
    ? await sendEmail({ email: r.email, name: r.owner_name }, 'Your crackers.org.in seller request', [
        `Hi ${r.owner_name},`,
        `We could not approve ${r.company_name} as a seller on crackers.org.in. Reason: ${reason.slice(0, 500)}`,
        'You can register again at any time with corrected details.',
      ])
    : true;
  await tellReferrer(r.referrer_id, r.company_name, false);
  return { ok: true as const, emailed };
}
