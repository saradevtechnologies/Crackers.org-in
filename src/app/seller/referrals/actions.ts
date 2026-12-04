'use server';

import { revalidatePath } from 'next/cache';
import { getSession } from '@/lib/auth';
import { limit } from '@/lib/rate-limit';
import { cancelReferral, createReferral, referralFieldTaken, resendConsent } from '@/lib/referrals';
import type { SellerUniqueField } from '@/lib/sellers-admin';

/** The signed-in user's shop, only when approved. */
async function myShop() {
  const { supabase, user } = await getSession();
  if (!user) return null;
  const { data } = await supabase.from('sellers').select('id, company_name').eq('user_id', user.id).eq('status', 'approved').maybeSingle();
  return data as { id: string; company_name: string } | null;
}

const TRY_LATER = 'Could not check this now. Try again in a minute.';

export async function checkReferralField(field: SellerUniqueField, value: string) {
  const shop = await myShop();
  if (!shop || !['email', 'mobile', 'gst_number', 'licence_number'].includes(field)) return { error: null };
  // Limited, so this can't be used to test lists of numbers.
  const rl = await limit([{ key: `ref_check:${shop.id}`, max: 30, windowSec: 3600 }]);
  if (!rl.ok) return { error: null };
  return { error: await referralFieldTaken(field, String(value ?? '').slice(0, 200)).catch(() => null) };
}

export async function submitReferral(form: FormData) {
  const shop = await myShop();
  if (!shop) return { error: 'Only approved shops can refer a seller.' };
  if (form.get('confirm') !== 'on') return { error: 'Confirm that the shop agreed to be referred.' };
  const rl = await limit([{ key: `ref_submit:${shop.id}`, max: 15, windowSec: 86400 }]);
  if (!rl.ok) return { error: 'Too many tries today. Try again tomorrow.' };
  const g = (k: string) => String(form.get(k) ?? '');
  const file = form.get('licence');
  try {
    const r = await createReferral(
      shop,
      {
        company_name: g('company_name'),
        owner_name: g('owner_name'),
        mobile: g('mobile'),
        email: g('email'),
        gst_number: g('gst_number'),
        address: g('address'),
        licence_number: g('licence_number'),
        licence_expiry: g('licence_expiry'),
      },
      file instanceof Blob ? file : null,
    );
    if ('ok' in r) revalidatePath('/seller/referrals');
    return r;
  } catch {
    return { error: TRY_LATER };
  }
}

export async function resendReferral(id: string) {
  const shop = await myShop();
  if (!shop) return { error: 'Not allowed.' };
  const rl = await limit([{ key: `ref_resend:${id}`, max: 3, windowSec: 86400 }]);
  if (!rl.ok) return { error: 'Sent 3 times today already. Try again tomorrow.' };
  const r = await resendConsent(shop, id);
  revalidatePath('/seller/referrals');
  return r;
}

export async function withdrawReferral(id: string) {
  const shop = await myShop();
  if (!shop) return { error: 'Not allowed.' };
  const r = await cancelReferral(shop.id, id);
  revalidatePath('/seller/referrals');
  return r;
}
