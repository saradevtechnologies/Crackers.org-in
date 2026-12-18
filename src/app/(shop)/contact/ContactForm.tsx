'use client';

import { useState, useTransition } from 'react';
import { ErrorNote } from '@/components/ui';
import { useT } from '@/components/Lang';
import { sendContactMessage } from './actions';

export function ContactForm() {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();

  if (sent)
    return (
      <div role="status" className="animate-pop flex flex-col items-center gap-2 rounded-2xl bg-leaf-light px-5 py-8 text-center text-leaf-dark">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-2xl" aria-hidden="true">
          ✓
        </span>
        <p className="font-semibold">{t('ct.sent')}</p>
      </div>
    );

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        start(async () => {
          setError(null);
          const r = await sendContactMessage({
            name: String(f.get('name') ?? ''),
            phone: String(f.get('phone') ?? ''),
            message: String(f.get('message') ?? ''),
            website: String(f.get('website') ?? ''),
          });
          if ('error' in r && r.error) return setError(r.error);
          setSent(true);
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="ct-name" className="text-sm font-medium">
            {t('ct.name')}
          </label>
          <input id="ct-name" name="name" className="input" required minLength={2} maxLength={80} autoComplete="name" />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="ct-phone" className="text-sm font-medium">
            {t('ct.phone')}
          </label>
          <div className="flex items-stretch overflow-hidden rounded-xl border border-line bg-white focus-within:border-gold focus-within:shadow-glow">
            <span className="flex items-center border-r border-line bg-cream px-3 font-medium text-navy">+91</span>
            <input id="ct-phone" name="phone" required inputMode="numeric" maxLength={14} autoComplete="tel-national" placeholder="98765 43210" className="h-11 min-w-0 flex-1 bg-transparent px-3 outline-none" />
          </div>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="ct-message" className="text-sm font-medium">
          {t('ct.message')}
        </label>
        <textarea id="ct-message" name="message" rows={4} className="input" required minLength={5} maxLength={2000} />
      </div>
      {/* Honeypot for bots; hidden from people and screen readers. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      <ErrorNote msg={error} />
      <button className="btn-primary min-h-[48px] w-full sm:w-fit sm:px-8" disabled={pending}>
        {pending ? t('ct.sending') : t('ct.send')}
      </button>
    </form>
  );
}
