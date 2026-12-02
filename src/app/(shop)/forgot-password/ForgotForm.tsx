'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { ErrorNote, Field } from '@/components/ui';
import { useT } from '@/components/Lang';
import { requestPasswordReset } from '../auth/actions';
import { CodeForm } from '../auth/CodeForm';

/** Step 1: email. Step 2: type the code from the email (or tap the email's button). */
export function ForgotForm({ initialEmail, firstTime }: { initialEmail: string; firstTime: boolean }) {
  const t = useT();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (sentTo) {
    return (
      <div className="mx-auto flex max-w-sm flex-col gap-4">
        <div className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-6 shadow-soft">
          <div>
            <h1 className="text-2xl font-semibold">{t('code.title')}</h1>
            <p className="mt-1 text-sm text-muted">{t('code.sentTo', { email: sentTo })}</p>
          </div>
          <CodeForm email={sentTo} startWait={60} />
        </div>
        <p className="text-center text-sm text-muted">
          {t('code.noEmail')}{' '}
          <button type="button" className="font-medium text-maroon" onClick={() => setSentTo(null)}>
            {t('code.changeEmail')}
          </button>
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-sm flex-col gap-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const email = String(new FormData(e.currentTarget).get('email') ?? '').trim().toLowerCase();
          setError(null);
          start(async () => {
            const r = await requestPasswordReset(email);
            if (r.ok) setSentTo(email);
            else setError(r.message);
          });
        }}
        className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-6 shadow-soft"
      >
        <div>
          <h1 className="text-2xl font-semibold">{t(firstTime ? 'forgot.firstTitle' : 'forgot.title')}</h1>
          <p className="mt-1 text-sm text-muted">{t(firstTime ? 'forgot.firstSub' : 'forgot.sub')}</p>
        </div>
        <Field label={t('pw.email')} name="email" type="email" inputMode="email" autoComplete="email" required defaultValue={initialEmail} />
        <ErrorNote msg={error} />
        <button className="btn-primary min-h-[48px]" disabled={pending}>
          {pending ? t('login.sending') : t('forgot.sendCode')}
        </button>
      </form>
      <p className="text-center text-sm text-muted">
        <Link href="/auth/code">{t('code.haveCode')}</Link>
      </p>
      <p className="text-center text-sm text-muted">
        {t('forgot.customer')} <Link href="/login">{t('login.getOtp')}</Link>
      </p>
    </div>
  );
}
