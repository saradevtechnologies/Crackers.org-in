import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { getT } from '@/lib/i18n';
import { PageTitle } from '@/components/ui';
import { ShopForm } from './start/ShopForm';

export const metadata = { title: 'Sell on crackers.org.in' };

/**
 * Public seller page (shared by link and QR from Admin → Sellers → Share).
 * Signed out: how it works, plus create account / log in. Signed in without a shop: the shop form.
 */
export default async function SellPage() {
  const { supabase, user, profile } = await getSession();
  const t = getT();

  if (user) {
    if (profile?.role === 'admin') redirect('/admin');
    const { data: existing } = await supabase.from('sellers').select('id').eq('user_id', user.id).maybeSingle();
    if (existing) redirect('/seller');
    return (
      <div className="mx-auto max-w-2xl">
        <PageTitle title={t('rs.title')} sub={t('rs.subSignedIn')} />
        <ShopForm loginEmail={user.email ?? ''} />
      </div>
    );
  }

  const steps = [t('sell.step1'), t('sell.step2'), t('sell.step3'), t('sell.step4')];
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6">
      <PageTitle title={t('sell.title')} sub={t('sell.sub')} />
      <ol className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5 shadow-soft">
        {steps.map((s, i) => (
          <li key={s} className="flex items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gold/20 font-semibold text-navy">{i + 1}</span>
            <span>{s}</span>
          </li>
        ))}
      </ol>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Link href="/sell/start" className="btn-primary min-h-[48px] flex-1 text-center">
          {t('sell.create')}
        </Link>
        <Link href="/login/email?next=/sell" className="btn-ghost min-h-[48px] flex-1 text-center">
          {t('sell.haveAccount')} {t('sell.login')}
        </Link>
      </div>
    </div>
  );
}
