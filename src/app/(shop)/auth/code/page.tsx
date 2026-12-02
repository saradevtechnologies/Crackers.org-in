import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { CodeForm } from '../CodeForm';

export const metadata = { title: 'Enter your code' };

/** For anyone holding an invite or reset email: type the code printed in it. */
export default function EnterCodePage() {
  const t = getT();
  return (
    <div className="mx-auto flex max-w-sm flex-col gap-4">
      <div className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-6 shadow-soft">
        <div>
          <h1 className="text-2xl font-semibold">{t('code.title')}</h1>
          <p className="mt-1 text-sm text-muted">{t('code.pageSub')}</p>
        </div>
        <CodeForm />
      </div>
      <p className="text-center text-sm text-muted">
        {t('code.noCode')} <Link href="/forgot-password">{t('forgot.sendCode')}</Link>
      </p>
    </div>
  );
}
