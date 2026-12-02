'use client';

import { useEffect, useState } from 'react';
import { ErrorNote, OkNote } from '@/components/ui';
import { useLang, useT } from '@/components/Lang';
import { waitText } from '@/lib/copy';
import { requestPasswordReset, verifyEmailCode } from './actions';

const RESEND_SECONDS = 60; // Supabase sends at most one email per address every 60 seconds.

/**
 * Type the code from the email instead of tapping its link. With `email` set (forgot-password step 2)
 * only the code box shows, plus Resend; without it (the /auth/code page) the email box shows too.
 */
export function CodeForm({ email: fixedEmail, startWait = 0 }: { email?: string; startWait?: number }) {
  const t = useT();
  const lang = useLang();
  const [email, setEmail] = useState(fixedEmail ?? '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [wait, setWait] = useState(startWait);

  useEffect(() => {
    if (wait <= 0) return;
    const id = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(id);
  }, [wait]);

  const verify = async (c: string) => {
    if (busy || c.length < 6) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    const r = await verifyEmailCode(email, c);
    if (r.ok) {
      // Full page load so the server sees the new login cookies.
      window.location.assign(r.next);
      return;
    }
    setBusy(false);
    setCode('');
    setError(r.error);
  };

  const resend = async () => {
    setError(null);
    setInfo(null);
    setWait(RESEND_SECONDS);
    const r = await requestPasswordReset(email);
    if (r.ok) setInfo(t('code.resent'));
    else setError(r.message);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        verify(code);
      }}
      className="flex flex-col gap-3"
    >
      {!fixedEmail && (
        <label className="flex flex-col gap-1 text-sm font-medium">
          {t('pw.email')}
          <input
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="input h-12"
          />
        </label>
      )}
      <label htmlFor="email-code" className="text-sm font-medium">
        {t('code.label')}
      </label>
      <input
        id="email-code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={10}
        value={code}
        onChange={(e) => {
          const v = e.target.value.replace(/\D/g, '').slice(0, 10);
          setCode(v);
          // Codes are 6 digits by default; longer ones are submitted with the button.
          if (v.length === 6 && email) verify(v);
        }}
        className="input h-14 text-center text-2xl tracking-[0.4em]"
        placeholder="••••••"
        autoFocus={!!fixedEmail}
      />
      <ErrorNote msg={error} />
      <OkNote msg={info} />
      <button className="btn-primary min-h-[48px]" disabled={busy || code.length < 6 || !email}>
        {busy ? t('login.verifying') : t('code.verify')}
      </button>
      {fixedEmail && (
        <button type="button" className="min-h-[44px] text-sm font-medium text-maroon disabled:text-muted" disabled={wait > 0} onClick={resend}>
          {wait > 0 ? t('login.resendWait', { wait: waitText(wait, lang) }) : t('code.resend')}
        </button>
      )}
      <p className="text-center text-xs text-muted">{t('code.newestOnly')}</p>
    </form>
  );
}
