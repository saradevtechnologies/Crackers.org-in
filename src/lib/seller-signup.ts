import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { siteUrl } from '@/lib/bulk';
import { LICENCE_TYPES, cleanSellerInput, sellerFieldTaken, sellerInputProblem, sellerMinOrder, type NewSellerInput, type SellerInputProblem, type SellerUniqueField } from '@/lib/sellers-admin';

/*
 * Public seller registration (/sell/start, and /sell when signed in without a shop).
 * Signed out: the shop is saved as pending and an invite email is sent to the email in the form.
 * Tapping it verifies the email and opens "Set your password". Admins can approve only after that (0015).
 * The mobile number is stored on the shop for WhatsApp updates but is never attached to the login,
 * because nobody has proved they own it.
 */

export type SignupFail =
  | { kind: 'problem'; problem: SellerInputProblem }
  | { kind: 'taken'; field: SellerUniqueField }
  | { kind: 'exists' }
  | { kind: 'admin' }
  | { kind: 'hasShop' }
  | { kind: 'send' }
  | { kind: 'save' };

export type SignupResult = { ok: true; shopId: string; emailSent: boolean } | { ok: false; fail: SignupFail };

const fail = (f: SignupFail): SignupResult => ({ ok: false, fail: f });

/** The invite email doubles as the verification email: its button and code verify the address and lead to the password form. */
async function sendVerifyEmail(email: string, fullName: string) {
  const { data, error } = await createAdminClient().auth.admin.inviteUserByEmail(email, {
    data: { full_name: fullName },
    redirectTo: `${siteUrl()}/auth/confirm?next=/auth/set-password`,
  });
  return error || !data.user ? null : data.user.id;
}

/** Which unique field is already used by a shop, if any. */
async function firstTaken(v: ReturnType<typeof cleanSellerInput>) {
  const fields: [SellerUniqueField, string][] = [
    ['email', v.email],
    ['mobile', `+91${v.mobile}`],
    ['gst_number', v.gst_number],
    ['licence_number', v.licence_number],
  ];
  const taken = await Promise.all(fields.map(([f, val]) => (val ? sellerFieldTaken(f, val) : null)));
  const i = taken.findIndex(Boolean);
  return i === -1 ? null : fields[i][0];
}

/**
 * `signedInUserId`: the visitor is already logged in (customer). The shop is attached to that login and
 * no email verification is needed, since they proved who they are when logging in.
 */
export async function registerShop(raw: NewSellerInput, licence: Blob | null, signedInUserId: string | null): Promise<SignupResult> {
  const v = cleanSellerInput(raw);
  const problem = sellerInputProblem(v, licence, { emailRequired: true });
  if (problem || !licence) return fail({ kind: 'problem', problem: problem ?? 'licFile' });

  const taken = await firstTaken(v);
  if (taken) return fail({ kind: 'taken', field: taken });

  const admin = createAdminClient();
  let userId: string;
  let created = false;
  let emailSent = false;

  if (signedInUserId) {
    userId = signedInUserId;
    const [{ data: existing }, { data: prof }] = await Promise.all([
      admin.from('sellers').select('id').eq('user_id', userId).maybeSingle(),
      admin.from('profiles').select('role').eq('id', userId).maybeSingle(),
    ]);
    if (existing) return fail({ kind: 'hasShop' });
    if (prof?.role === 'admin') return fail({ kind: 'admin' });
  } else {
    const { data: found } = await admin.rpc('find_user_by_email', { p_email: v.email });
    if (found) {
      // A login with a verified email (customer, bulk buyer, seller, admin): they must log in first.
      const { data: u } = await admin.auth.admin.getUserById(String(found));
      if (!u.user || u.user.email_confirmed_at) return fail({ kind: 'exists' });
      const [{ data: existing }, { data: prof }, { data: bulk }] = await Promise.all([
        admin.from('sellers').select('id').eq('user_id', u.user.id).maybeSingle(),
        admin.from('profiles').select('role').eq('id', u.user.id).maybeSingle(),
        admin.from('bulk_applications').select('id').eq('user_id', u.user.id).maybeSingle(),
      ]);
      if (existing || bulk || prof?.role !== 'customer' || u.user.phone || u.user.last_sign_in_at) return fail({ kind: 'exists' });
      // An unfinished sign-up that never verified its email and has nothing attached: carry on with it (the email is sent again).
    }
    const id = await sendVerifyEmail(v.email, v.owner_name);
    if (!id) return fail({ kind: 'send' });
    userId = id;
    created = !found;
    emailSent = true;
  }

  // From here on, undo a brand-new login if saving the shop fails, so the person can simply try again.
  const undo = async () => {
    if (created) await admin.auth.admin.deleteUser(userId);
  };

  const path = `${userId}/licence-${Date.now()}.${LICENCE_TYPES[licence.type]}`;
  const up = await admin.storage.from('licences').upload(path, licence, { contentType: licence.type });
  if (up.error) {
    await undo();
    return fail({ kind: 'save' });
  }

  const { data: shopId } = await admin.rpc('generate_shop_id');
  const { data: seller, error } = await admin
    .from('sellers')
    .insert({
      user_id: userId,
      shop_id: shopId as string,
      company_name: v.company_name,
      gst_number: v.gst_number,
      contact_phone: `+91${v.mobile}`,
      email: v.email,
      address: v.address,
      licence_number: v.licence_number,
      licence_path: path,
      licence_expiry: v.licence_expiry,
      upi_id: v.upi_id.trim() || null,
      min_order: sellerMinOrder(v.min_order),
      status: 'pending',
      email_verify_required: !signedInUserId,
      admin_note: signedInUserId ? 'Registered by the seller (signed in)' : 'Registered by the seller',
    })
    .select('shop_id')
    .single();
  if (error || !seller) {
    await admin.storage.from('licences').remove([path]);
    await undo();
    return fail({ kind: 'save' });
  }

  await admin.from('profiles').update({ role: 'seller', full_name: v.owner_name }).eq('id', userId).eq('role', 'customer');
  return { ok: true, shopId: seller.shop_id as string, emailSent };
}

/** "Resend the email" on the success screen: only for shops still waiting for their email to be verified. */
export async function resendShopVerification(emailRaw: string) {
  const email = emailRaw.trim().toLowerCase();
  const admin = createAdminClient();
  const { data: found } = await admin.rpc('find_user_by_email', { p_email: email });
  if (!found) return false;
  const { data: seller } = await admin.from('sellers').select('id').eq('user_id', String(found)).eq('email_verify_required', true).maybeSingle();
  if (!seller) return false;
  const { data: u } = await admin.auth.admin.getUserById(String(found));
  if (!u.user || u.user.email_confirmed_at) return false;
  return !!(await sendVerifyEmail(email, String(u.user.user_metadata?.full_name ?? '')));
}
