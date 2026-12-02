'use client';

import { useState, useTransition } from 'react';
import { useToast } from '@/components/Feedback';
import { Icon } from '@/components/ui';
import { nudgeShop } from '../actions';

/** Sends the shop a WhatsApp reminder about this order. */
export function NudgeButton({ id }: { id: string }) {
  const [state, setState] = useState<'idle' | 'sent' | 'error'>('idle');
  const [pending, start] = useTransition();
  const toast = useToast();
  return (
    <button
      type="button"
      className="btn-ghost min-h-[40px] px-3 text-xs"
      disabled={pending || state === 'sent'}
      onClick={() =>
        start(async () => {
          const r = await nudgeShop(id);
          setState(r.error ? 'error' : 'sent');
          toast(r.error ? { text: r.error, tone: 'error' } : 'WhatsApp reminder queued for the shop');
        })
      }
    >
      <Icon name={state === 'sent' ? 'check' : 'bell'} size={14} />
      {state === 'sent' ? 'Reminded' : state === 'error' ? 'Try again' : pending ? 'Sending…' : 'Nudge shop'}
    </button>
  );
}
