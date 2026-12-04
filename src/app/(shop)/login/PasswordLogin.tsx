'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ErrorNote, Field } from '@/components/ui';
import { PasswordInput } from '@/components/PasswordInput';
import { useT } from '@/components/Lang';
import { safeNext } from '@/lib/safe-next';
import { landingFor } from '@/lib/landing';
import { passwordLogin } from './actions';

export function PasswordLogin({ kind }: { kind: 'staff' | 'bulk' }) {
  const t = useT();
  const rawNext = useSearchParams().get('next');
  const next = safeNext(rawNext);
  const [error, setError] = useState<string | null>(null);
  const [unknownEmail, setUnknownEmail] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    start(async () => {
      setError(null);
      setUnknownEmail(null);
      const email = String(f.get('email')).trim();
      const r = await passwordLogin(email, String(f.get('password')), kind);
      // No login uses this email: say so plainly, and show where to go next.
      if (r.error && 'noUser' in r && r.noUser && kind === 'staff') return setUnknownEmail(email);
      if (r.error) return setError(r.error);
      // Admins and sellers always land in their dashboard. Full page load, so no page cached while signed out is reused.
      window.location.assign(landingFor(r.role, rawNext ? next : ''));
    });
  };

  return (
    <form onSubmit={submit} className="mx-auto flex max-w-sm flex-col gap-4 rounded-2xl border border-line bg-white p-6">
      <div>
        <h1 className="text-2xl font-semibold">{kind === 'bulk' ? t('pw.titleBulk') : t('pw.titleStaff')}</h1>
        {kind === 'bulk' && <p className="mt-1 text-sm text-muted">{t('pw.subBulk')}</p>}
      </div>
      <Field label={t('pw.email')} name="email" type="email" required autoComplete="email" inputMode="email" />
      <PasswordInput label={t('pw.password')} id="password" required autoComplete="current-password" />
      <ErrorNote msg={error} />
      {unknownEmail && (
        <div role="alert" className="flex flex-col gap-2 rounded-lg bg-maroon-light px-3 py-2 text-sm text-maroon-dark">
          <p>{t('pw.noAccount', { email: unknownEmail })}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <Link href={`/login?next=${encodeURIComponent(next)}`}>{t('pw.mobileLogin')}</Link>
            <Link href={`/sell/start?email=${encodeURIComponent(unknownEmail)}`}>{t('pw.createWith')}</Link>
          </div>
        </div>
      )}
      <button className="btn-primary min-h-[48px]" disabled={pending}>
        {pending ? t('pw.signingIn') : t('pw.signIn')}
      </button>
      <div className="flex flex-col items-center gap-2 text-sm">
        <Link href="/forgot-password">{t('pw.forgot')}</Link>
        {kind === 'staff' && (
          <Link href="/sell/start" className="font-semibold">
            {t('pw.firstTime')}
          </Link>
        )}
        {kind === 'bulk' && <Link href="/bulk/apply">{t('pw.notApplied')}</Link>}
        <Link href={`/login?next=${encodeURIComponent(next)}`} className="text-muted">
          {t('pw.customerLink')}
        </Link>
      </div>
    </form>
  );
}
