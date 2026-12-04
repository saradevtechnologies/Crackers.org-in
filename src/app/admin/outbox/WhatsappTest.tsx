'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { ErrorNote } from '@/components/ui';
import { recordManualTest, sendWhatsappTest, whatsappTestStatus } from './actions';

const LABEL: Record<string, string> = {
  queued: 'Waiting to be sent…',
  sending: 'Sending…',
  sent: 'Accepted by WhatsApp. Waiting for the delivery report…',
  delivered: '✓ Delivered to the phone',
  read: '✓ Delivered and read',
  failed: '✗ Failed',
};

export function WhatsappTest({ manual }: { manual: boolean }) {
  const router = useRouter();
  const [mobile, setMobile] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [id, setId] = useState<number | null>(null);
  const [state, setState] = useState<{ status: string; detail: string | null; timedOut?: boolean } | null>(null);
  const [pending, start] = useTransition();

  // Follow the test for a minute, until it is read or fails.
  useEffect(() => {
    if (id === null) return;
    let stop = false;
    let n = 0;
    const tick = async () => {
      const r = await whatsappTestStatus(id).catch(() => null);
      if (stop) return;
      if (r && 'status' in r && r.status) {
        setState({ status: r.status, detail: r.detail ?? null });
        if (r.status === 'failed' || r.status === 'read') return router.refresh();
      }
      if (++n < 20) setTimeout(tick, 3000);
      else {
        setState((s) => (s ? { ...s, timedOut: true } : s));
        router.refresh();
      }
    };
    tick();
    return () => {
      stop = true;
    };
  }, [id, router]);

  const record = (arrived: boolean) =>
    start(async () => {
      const r = await recordManualTest(arrived);
      if (r.error) return setError(r.error);
      setLink(null);
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            setError(null);
            setState(null);
            setId(null);
            const r = await sendWhatsappTest(mobile);
            if (r.error) return setError(r.error);
            if (r.link) setLink(r.link);
            if (r.id) setId(r.id);
          });
        }}
      >
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Send a test to this mobile
          <input className="input w-56" inputMode="tel" autoComplete="tel" placeholder="10-digit number" value={mobile} onChange={(e) => setMobile(e.target.value)} required />
        </label>
        <button className="btn-green min-h-[44px]" disabled={pending}>
          {pending ? 'Please wait…' : manual ? 'Prepare test' : 'Send test'}
        </button>
      </form>
      <ErrorNote msg={error} />
      {link && (
        <div className="flex flex-col gap-3 rounded-xl bg-cream p-3 text-sm">
          <a href={link} target="_blank" rel="noreferrer" className="btn-green w-fit">
            1. Open WhatsApp and send it
          </a>
          <p className="font-medium">2. Did the message arrive?</p>
          <div className="flex gap-2">
            <button type="button" className="btn-ghost" disabled={pending} onClick={() => record(true)}>
              Yes, it arrived
            </button>
            <button type="button" className="btn-ghost" disabled={pending} onClick={() => record(false)}>
              No
            </button>
          </div>
        </div>
      )}
      {state && (
        <p
          role="status"
          className={`rounded-xl px-3 py-2 text-sm ${state.status === 'failed' ? 'bg-maroon-light text-maroon-dark' : state.status === 'delivered' || state.status === 'read' ? 'bg-leaf-light text-leaf-dark' : 'bg-cream'}`}
        >
          {state.timedOut && state.status === 'sent'
            ? 'WhatsApp accepted it, but no delivery report came within a minute. Check the phone, and the webhook setup.'
            : LABEL[state.status] ?? state.status}
          {state.detail ? `: ${state.detail}` : ''}
        </p>
      )}
    </div>
  );
}
