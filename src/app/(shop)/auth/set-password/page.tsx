import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { getT } from '@/lib/i18n';
import { resetGate, stepUpVerified } from '@/lib/password-reset';
import { safeNext } from '@/lib/safe-next';
import { SetPasswordForm } from '../SetPasswordForm';

export const metadata = { title: 'Set your password' };

export default async function SetPasswordPage({ searchParams }: { searchParams: { next?: string } }) {
  const { supabase, user, profile } = await getSession();
  if (!user || !profile) redirect('/auth/link-expired');
  const { link, gate, firstTime } = await resetGate(supabase, profile);
  if (!link.invite && !link.recovery) redirect('/auth/link-expired');
  // Invites go straight to the form; resets need only the email code unless RESET_PHONE_CHECK is on.
  if (gate === 'blocked' || (gate === 'code' && !(await stepUpVerified(user.id)))) redirect('/auth/reset-verify');
  const t = getT();
  return (
    <div className="mx-auto flex max-w-sm flex-col gap-4 rounded-2xl border border-line bg-white p-6 shadow-soft">
      <div>
        <h1 className="text-2xl font-semibold">{t(firstTime ? 'pwset.createTitle' : 'pwset.title')}</h1>
        <p className="mt-1 text-sm text-muted">
          {t('pwset.sub')} {user.email && <span className="font-medium text-navy">{user.email}</span>}
        </p>
      </div>
      <SetPasswordForm next={safeNext(typeof searchParams.next === 'string' ? searchParams.next : '', '')} />
    </div>
  );
}
