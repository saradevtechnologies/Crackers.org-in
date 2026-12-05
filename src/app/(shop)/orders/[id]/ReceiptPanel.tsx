'use client';

import { useState, useTransition } from 'react';
import { ErrorNote } from '@/components/ui';
import { confirmReceived, reportNotReceived } from './actions';

/**
 * Shown on a dispatched parcel: "I received it" closes it; "Not received yet" stops the
 * automatic confirmation so we can follow up with the shop and transport.
 */
export function ReceiptPanel({
  orderId,
  subOrderId,
  issue,
  autoOn,
}: {
  orderId: string;
  subOrderId: string;
  issue: string | null;
  /** Date it will be marked received automatically, e.g. "20 Dec". Null once the customer reported a problem. */
  autoOn: string | null;
}) {
  const [mode, setMode] = useState<null | 'confirm' | 'report'>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const act = (fn: () => Promise<{ error?: string; ok?: boolean }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (r.error) setError(r.error);
      else setMode(null);
    });

  return (
    <div className="flex flex-col gap-2 rounded-xl border-2 border-leaf/40 bg-[#EEF7EF] p-3 text-sm">
      {issue ? (
        <p>
          <span className="font-semibold">You told us it hasn't reached you.</span> We're checking with the shop and transport and will
          contact you. Got it now? Tap below.
        </p>
      ) : (
        <p>
          <span className="font-semibold">Collected your parcel?</span> Tap "I received it" so we can close this order.
          {autoOn && <span className="text-muted"> If we don't hear from you, it will be marked received on {autoOn}.</span>}
        </p>
      )}

      {mode === null && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-green min-h-[44px]" onClick={() => setMode('confirm')}>
            I received it
          </button>
          {!issue && (
            <button type="button" className="btn-ghost min-h-[44px]" onClick={() => setMode('report')}>
              Not received yet
            </button>
          )}
        </div>
      )}

      {mode === 'confirm' && (
        <div className="flex flex-wrap items-center gap-2">
          <span>Have you collected all the boxes from this shop?</span>
          <button type="button" className="btn-green min-h-[44px]" disabled={pending} onClick={() => act(() => confirmReceived(orderId, subOrderId))}>
            {pending ? 'Saving…' : 'Yes, I received it'}
          </button>
          <button type="button" className="btn-ghost min-h-[44px]" onClick={() => setMode(null)}>
            Back
          </button>
        </div>
      )}

      {mode === 'report' && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const note = String(new FormData(e.currentTarget).get('note') ?? '');
            act(() => reportNotReceived(orderId, subOrderId, note));
          }}
        >
          <label htmlFor={`n-${subOrderId}`} className="font-medium">
            What happened? (optional)
          </label>
          <input id={`n-${subOrderId}`} name="note" className="input" maxLength={300} placeholder="Transport office says it hasn't arrived" />
          <div className="flex gap-2">
            <button className="btn-outline min-h-[44px]" disabled={pending}>
              {pending ? 'Sending…' : 'Tell crackers.org.in'}
            </button>
            <button type="button" className="btn-ghost min-h-[44px]" onClick={() => setMode(null)}>
              Back
            </button>
          </div>
        </form>
      )}
      <ErrorNote msg={error} />
    </div>
  );
}
