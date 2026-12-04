'use client';

import Link from 'next/link';
import { useEffect, useState, useTransition } from 'react';
import { ErrorNote, Field } from '@/components/ui';
import { MoneyField } from '@/components/MoneyField';
import { DocPicker } from '@/components/DocPicker';
import { Turnstile } from '@/components/Turnstile';
import { useT } from '@/components/Lang';
import { checkShopField, resendShopEmail, submitShop } from './actions';

/** Seconds between verification emails (the server enforces the same gap). */
export const RESEND_GAP_SEC = 60;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

type Unique = 'email' | 'mobile' | 'gst_number' | 'licence_number';

function Taken({ msg }: { msg?: string }) {
  if (!msg) return null;
  return (
    <p role="alert" className="-mt-2 text-sm text-maroon">
      {msg}
    </p>
  );
}

/**
 * Seller registration: the same fields as Admin → Add seller.
 * Signed out (`loginEmail` null): we email a verification link, then they set a password.
 * Signed in: the shop is attached to their login and they go to the seller panel.
 */
export function ShopForm({ loginEmail, initialEmail = '' }: { loginEmail: string | null; initialEmail?: string }) {
  const t = useT();
  const signedIn = loginEmail !== null;
  const [licence, setLicence] = useState<File | null>(null);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exists, setExists] = useState(false);
  const [done, setDone] = useState<{ shopId: string; email: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // Countdown until "Send the email again" works; starts when an email has just been sent.
  const [wait, setWait] = useState(0);
  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => Math.max(0, w - 1)), 1000);
    return () => clearTimeout(id);
  }, [wait]);
  const [pending, start] = useTransition();
  // Live duplicate checks (the server checks again when saving).
  const [taken, setTaken] = useState<Partial<Record<Unique, string>>>({});
  const check = (field: Unique) => async (e: React.FocusEvent<HTMLInputElement>) => {
    const value = e.currentTarget.value;
    const r = value.trim() ? await checkShopField(field, value) : { error: null };
    setTaken((x) => ({ ...x, [field]: r.error ?? undefined }));
  };
  const clear = (field: Unique) => () => taken[field] && setTaken((x) => ({ ...x, [field]: undefined }));
  const hasClash = Object.values(taken).some(Boolean);

  if (done)
    return (
      <div className="animate-pop flex flex-col gap-3 rounded-2xl border border-leaf/30 bg-leaf-light p-6 text-leaf-dark">
        <p className="text-xl font-semibold">✉️ {t('rs.doneTitle')}</p>
        <p>{t('rs.doneBody', { email: done.email })}</p>
        <p className="text-sm">{t('rs.doneNext', { shop: done.shopId })}</p>
        <p className="text-sm text-muted">{t('rs.spam')}</p>
        {note && <p className="text-sm font-medium">{note}</p>}
        <ErrorNote msg={error} />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-ghost"
            disabled={pending || wait > 0}
            aria-live="polite"
            onClick={() =>
              start(async () => {
                setError(null);
                setNote(null);
                const r = await resendShopEmail(done.email);
                if ('wait' in r && r.wait) setWait(r.wait);
                if ('error' in r && r.error) setError(r.error);
                else {
                  setNote(t('rs.resent'));
                  setWait(RESEND_GAP_SEC);
                }
              })
            }
          >
            {wait > 0 ? t('rs.resendIn', { time: clock(wait) }) : t('rs.resend')}
          </button>
          <Link href="/login/email" className="btn-primary">
            {t('sell.login')}
          </Link>
        </div>
      </div>
    );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        if (licence) f.set('licence', licence);
        if (captcha) f.set('captcha', captcha);
        const email = String(f.get('email') ?? '').trim();
        start(async () => {
          setError(null);
          setExists(false);
          const r = await submitShop(f);
          if ('error' in r && r.error) {
            setError(r.error);
            setExists(!!r.exists);
            if (r.taken) setTaken((x) => ({ ...x, [r.taken as Unique]: r.error }));
            return;
          }
          if (!('ok' in r)) return;
          // Signed in: straight to the seller panel, which shows "Under review" until approved.
          if (r.signedIn) return window.location.assign('/seller');
          setDone({ shopId: r.shopId ?? '', email });
          setWait(RESEND_GAP_SEC);
          window.scrollTo({ top: 0 });
        });
      }}
      className="flex flex-col gap-5"
    >
      <section className="grid gap-4 rounded-2xl border border-line bg-white p-4 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">{t('rs.shop')}</h2>
        <Field label={t('rs.company')} name="company_name" required maxLength={120} />
        <Field label={t('rs.owner')} name="owner_name" required autoComplete="name" maxLength={80} />
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label htmlFor="address" className="text-sm font-medium">
            {t('rs.address')}
          </label>
          <textarea id="address" name="address" rows={2} className="input" required maxLength={400} />
        </div>
        <div className="flex flex-col gap-3">
          <Field label={t('rs.gst')} name="gst_number" required maxLength={15} placeholder="33ABCDE1234F1Z5" className="input font-mono uppercase" onBlur={check('gst_number')} onChange={clear('gst_number')} />
          <Taken msg={taken.gst_number} />
        </div>
        <MoneyField label={t('rs.minOrder')} name="min_order" decimals={0} defaultValue={5000} hint={t('rs.minHint')} />
      </section>

      <section className="grid gap-4 rounded-2xl border border-line bg-white p-4 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">{t('rs.login')}</h2>
        <div className="flex flex-col gap-3">
          <Field label={t('rs.mobile')} name="mobile" required inputMode="numeric" maxLength={14} autoComplete="tel" hint={t('rs.mobileHint')} onBlur={check('mobile')} onChange={clear('mobile')} />
          <Taken msg={taken.mobile} />
        </div>
        <div className="flex flex-col gap-3">
          {signedIn && loginEmail ? (
            <Field label={t('rs.email')} name="email" type="email" value={loginEmail} readOnly hint={t('rs.emailFixed')} />
          ) : (
            <Field
              label={t('rs.email')}
              name="email"
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              defaultValue={initialEmail}
              hint={signedIn ? undefined : t('rs.emailHint')}
              onBlur={check('email')}
              onChange={clear('email')}
            />
          )}
          <Taken msg={taken.email} />
        </div>
      </section>

      <section className="grid gap-4 rounded-2xl border border-line bg-white p-4 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">{t('rs.licence')}</h2>
        <div className="flex flex-col gap-3">
          <Field label={t('rs.licNo')} name="licence_number" required maxLength={60} onBlur={check('licence_number')} onChange={clear('licence_number')} />
          <Taken msg={taken.licence_number} />
        </div>
        <Field label={t('rs.licExp')} name="licence_expiry" type="date" required min={new Date(Date.now() + 86400_000).toISOString().slice(0, 10)} />
        <div className="sm:col-span-2">
          <DocPicker id="licence_file" label={t('rs.licCopy')} file={licence} onChange={setLicence} hint={t('rs.licHint')} />
        </div>
        <Field label={t('rs.upi')} name="upi_id" placeholder="shopname@okaxis" maxLength={60} />
      </section>

      {!signedIn && <Turnstile onToken={setCaptcha} />}
      <ErrorNote msg={error} />
      {exists && (
        <div className="flex flex-wrap gap-2 text-sm">
          <Link href="/login/email?next=/sell" className="btn-primary">
            {t('sell.login')}
          </Link>
          <Link href="/forgot-password" className="btn-ghost">
            {t('pw.forgot')}
          </Link>
        </div>
      )}
      {hasClash && <ErrorNote msg={t('rs.clash')} />}
      <button className="btn-primary min-h-[48px] w-full sm:w-fit" disabled={pending || hasClash}>
        {pending ? t('rs.saving') : t('rs.submit')}
      </button>
      {!signedIn && (
        <p className="text-sm text-muted">
          {t('sell.haveAccount')} <Link href="/login/email?next=/sell">{t('sell.login')}</Link>
        </p>
      )}
    </form>
  );
}
