'use client';

import { useState, useTransition } from 'react';
import { ErrorNote, OkNote } from '@/components/ui';
import { sendOrderToMe } from './whatsapp-actions';

/** Always shown on the order page: get the order details on WhatsApp. */
export function WhatsappCard({ orderId, shareHref, helpHref, masked, status, auto }: { orderId: string; shareHref: string; helpHref: string | null; masked: string; status: string | null; auto: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <section aria-label="WhatsApp" className="flex flex-col gap-3 rounded-2xl border-2 border-[#25D366] bg-[#F0FBF4] p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-base font-semibold text-[#0B5D3B]">💬 Order details on WhatsApp</p>
        {status && <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-[#0B5D3B]">{status}</span>}
      </div>
      <div className="flex flex-wrap gap-2">
        <a href={shareHref} target="_blank" rel="noreferrer" className="btn-green min-h-[44px]">
          Open in WhatsApp
        </a>
        {auto && (
          <button
            type="button"
            className="btn-ghost min-h-[44px] bg-white"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setError(null);
                setOk(null);
                const r = await sendOrderToMe(orderId);
                if (r.error) setError(r.error);
                else setOk(`Sending to ${masked}.`);
              })
            }
          >
            {pending ? 'Sending…' : `Send to ${masked}`}
          </button>
        )}
        {helpHref && (
          <a href={helpHref} target="_blank" rel="noreferrer" className="btn-ghost min-h-[44px] bg-white">
            Ask us on WhatsApp
          </a>
        )}
      </div>
      <ErrorNote msg={error} />
      <OkNote msg={ok} />
    </section>
  );
}
