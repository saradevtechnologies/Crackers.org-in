'use client';

import { useState, useTransition } from 'react';
import { ErrorNote } from '@/components/ui';
import { useT } from '@/components/Lang';
import { requestPasswordReset } from '../actions';
import { CodeForm } from '../CodeForm';

/** Step 1: email a code to the signed-in account. Step 2: type it (CodeForm), which opens the new-password form. */
export function ChangePasswordForm({ email }: { email: string }) {
  const t = useT();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="mx-auto flex max-w-sm flex-col gap-4 rounded-2xl border border-line bg-white p-6 shadow-soft">
      <div>
        <h1 className="text-2xl font-semibold">{t('chpw.title')}</h1>
        <p className="mt-1 text-sm text-muted">{sent ? t('code.sentTo', { email }) : t('chpw.sub', { email })}</p>
      </div>
      {sent ? (
        <CodeForm email={email} startWait={60} />
      ) : (
        <>
          <ErrorNote msg={error} />
          <button
            className="btn-primary min-h-[48px]"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setError(null);
                const r = await requestPasswordReset(email);
                if (r.ok) setSent(true);
                else setError(r.message);
              })
            }
          >
            {pending ? t('login.sending') : t('forgot.sendCode')}
          </button>
        </>
      )}
    </div>
  );
}
