'use server';

import { getSession } from '@/lib/auth';
import { getLang } from '@/lib/i18n';
import { t, waitText, type MsgKey } from '@/lib/copy';
import { clientIp, limit, record } from '@/lib/rate-limit';
import { verifyTurnstile } from '@/lib/turnstile';
import { normaliseSellerField, sellerFieldTaken, type SellerInputProblem, type SellerUniqueField } from '@/lib/sellers-admin';
import { registerShop, resendShopVerification, type SignupFail } from '@/lib/seller-signup';

const PROBLEM: Record<SellerInputProblem, MsgKey> = {
  fill: 'rs.errFill',
  mobile: 'rs.errMobile',
  emailRequired: 'rs.errEmail',
  email: 'rs.errEmail',
  gst: 'rs.errGst',
  licDate: 'rs.errLicDate',
  min: 'rs.errMin',
  licFile: 'rs.errLicFile',
  licType: 'rs.errLicType',
};
const TAKEN: Record<SellerUniqueField, MsgKey> = {
  email: 'rs.takenEmail',
  mobile: 'rs.takenMobile',
  gst_number: 'rs.takenGst',
  licence_number: 'rs.takenLic',
};

function failText(f: SignupFail) {
  const lang = getLang();
  switch (f.kind) {
    case 'problem':
      return t(PROBLEM[f.problem], lang);
    case 'taken':
      return t(TAKEN[f.field], lang);
    case 'exists':
      return t('rs.exists', lang);
    case 'admin':
      return t('rs.adminLogin', lang);
    case 'hasShop':
      return t('rs.hasShop', lang);
    case 'send':
      return t('rs.errSend', lang);
    default:
      return t('rs.errSave', lang);
  }
}

/** Submit of the shop registration form (signed out on /sell/start, or signed in on /sell). */
export async function submitShop(form: FormData) {
  const lang = getLang();
  const { user } = await getSession();
  const ip = clientIp();
  const g = (k: string) => String(form.get(k) ?? '').slice(0, 500);

  const rl = await limit([
    { key: `shop_signup_ip:${ip}`, max: 8, windowSec: 3600 },
    ...(g('email') ? [{ key: `shop_signup_email:${g('email').trim().toLowerCase()}`, max: 4, windowSec: 3600 }] : []),
  ]);
  if (!rl.ok) return { error: t('code.limit', lang, { wait: waitText(rl.retryAfter, lang) }) };
  if (!user && !(await verifyTurnstile(g('captcha'), ip))) return { error: t('rs.errCaptcha', lang) };

  const file = form.get('licence');
  const r = await registerShop(
    {
      company_name: g('company_name'),
      owner_name: g('owner_name'),
      mobile: g('mobile'),
      // Signed-in sellers keep their login email when they have one.
      email: user?.email || g('email'),
      gst_number: g('gst_number'),
      address: g('address'),
      licence_number: g('licence_number'),
      licence_expiry: g('licence_expiry'),
      min_order: g('min_order'),
      upi_id: g('upi_id'),
    },
    file instanceof File ? file : null,
    user?.id ?? null,
  );
  if (!r.ok) return { error: failText(r.fail), exists: r.fail.kind === 'exists', taken: r.fail.kind === 'taken' ? r.fail.field : undefined };
  // The registration email counts as the first send: "Send again" waits a minute after it.
  if (r.emailSent) await record(resendGapKey(g('email')));
  return { ok: true as const, shopId: r.shopId, emailSent: r.emailSent, signedIn: !!user };
}

/** Live duplicate check while filling in the form. Says only "already registered", never which shop. */
export async function checkShopField(field: SellerUniqueField, value: string) {
  if (!['email', 'mobile', 'gst_number', 'licence_number'].includes(field)) return { error: null };
  const rl = await limit([{ key: `shop_field_ip:${clientIp()}`, max: 120, windowSec: 3600 }]);
  if (!rl.ok) return { error: null };
  const v = normaliseSellerField(field, String(value ?? '').slice(0, 200));
  try {
    return { error: (await sellerFieldTaken(field, v)) ? t(TAKEN[field], getLang()) : null };
  } catch {
    return { error: null };
  }
}

const RESEND_GAP_SEC = 60;
const resendGapKey = (email: string) => `shop_resend_gap:${email.trim().toLowerCase()}`;

/** "Send the email again": at most once a minute and 3 times an hour per email. `wait` is the seconds left. */
export async function resendShopEmail(email: string) {
  const lang = getLang();
  const rl = await limit([
    { key: resendGapKey(email), max: 1, windowSec: RESEND_GAP_SEC },
    { key: `shop_resend:${email.trim().toLowerCase()}`, max: 3, windowSec: 3600 },
    { key: `shop_resend_ip:${clientIp()}`, max: 10, windowSec: 3600 },
  ]);
  if (!rl.ok) return { error: t('code.limit', lang, { wait: waitText(rl.retryAfter, lang) }), wait: Math.max(1, Math.ceil(rl.retryAfter)) };
  return (await resendShopVerification(email)) ? { ok: true as const } : { error: t('rs.errSend', lang) };
}
