'use client';

import { useState, useTransition } from 'react';
import { useConfirm, useToast } from '@/components/Feedback';

/**
 * Change someone's mobile (admin screens). Users can't change their own: it receives security alerts
 * and password-reset codes. `save` is a bound server action taking 10 digits.
 */
export function PhoneForm({
  save,
  current,
  label = 'Change mobile',
  effect = 'Order alerts, mobile login and password-reset codes move to the new number.',
}: {
  save: (digits: string) => Promise<{ error?: string; ok?: boolean } | undefined>;
  current: string | null;
  label?: string;
  effect?: string;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [busy, start] = useTransition();
  const ask = useConfirm();
  const toast = useToast();

  if (!open) {
    return (
      <button type="button" className="btn-ghost min-h-[40px]" onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  }
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const digits = value.replace(/\D/g, '').slice(-10);
        if (!/^[6-9]\d{9}$/.test(digits)) return toast({ text: 'Enter a 10-digit mobile number.', tone: 'error' });
        const ok = await ask({
          title: `Set the mobile to +91 ${digits}?`,
          body: `${effect}${current ? ` ${current} gets a WhatsApp telling them.` : ''} Only do this after speaking to the person.`,
          confirmLabel: 'Change mobile',
        });
        if (!ok) return;
        start(async () => {
          const r = await save(digits);
          if (r?.error) toast({ text: r.error, tone: 'error' });
          else {
            toast('Mobile changed');
            setOpen(false);
            setValue('');
          }
        });
      }}
    >
      <input
        className="input h-10 w-44"
        inputMode="numeric"
        placeholder="10-digit mobile"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        autoFocus
      />
      <button className="btn-primary min-h-[40px]" disabled={busy}>
        {busy ? 'Saving…' : 'Save'}
      </button>
      <button type="button" className="btn-ghost min-h-[40px]" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </form>
  );
}
