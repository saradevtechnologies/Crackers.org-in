import { requireUser } from '@/lib/auth';
import { getT } from '@/lib/i18n';
import { ChangePasswordForm } from './ChangePasswordForm';

export const metadata = { title: 'Change password', robots: { index: false } };

/** Signed-in password change: a code is emailed to the account's own address, then a new password is chosen. */
export default async function ChangePasswordPage() {
  const { user } = await requireUser('/auth/change-password');
  const t = getT();
  if (!user.email) {
    return (
      <div className="mx-auto flex max-w-sm flex-col gap-3 rounded-2xl border border-line bg-white p-6 text-center shadow-soft">
        <h1 className="text-2xl font-semibold">{t('chpw.title')}</h1>
        <p className="text-sm text-muted">{t('chpw.noEmail')}</p>
      </div>
    );
  }
  return <ChangePasswordForm email={user.email} />;
}
