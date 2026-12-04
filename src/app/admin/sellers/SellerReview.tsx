'use client';

import { useState, useTransition } from 'react';
import { ErrorNote, OkNote } from '@/components/ui';
import type { SellerStatus } from '@/lib/types';
import { setSellerStatus } from '../actions';

const CHECKS = ['Licence copy is clear and readable', 'Licence number matches the copy', 'Licence is not expired', 'GSTIN looks valid and matches the shop'];
const REASONS = ['Licence copy unclear', 'Licence expired', "GSTIN doesn't match", 'Licence number does not match'];

/** Approve only after ticking the checklist; reject or suspend with a reason that is sent to the seller. */
export function SellerReview({ id, status, name, expired, emailUnverified = false }: { id: string; status: SellerStatus; name: string; expired: boolean; emailUnverified?: boolean }) {
  const [ticked, setTicked] = useState<boolean[]>(CHECKS.map(() => false));
  const [mode, setMode] = useState<null | 'rejected' | 'suspended'>(null);
  const [reason, setReason] = useState(expired ? 'Licence expired' : REASONS[0]);
  const [other, setOther] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (s: SellerStatus, note: string, msg: string) =>
    start(async () => {
      setError(null);
      const r = await setSellerStatus(id, s, note);
      if (r.error) setError(r.error);
      else {
        setOk(msg);
        setMode(null);
      }
    });

  const note = reason === 'other' ? other.trim() : reason;

  return (
    <div className="flex flex-col gap-3">
      {status === 'pending' && (
        <fieldset className="flex flex-col gap-1.5 rounded-xl bg-cream p-3">
          <legend className="px-1 text-sm font-semibold">Before approving</legend>
          {CHECKS.map((c, i) => (
            <label key={c} className="flex min-h-[36px] items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-5 w-5 accent-leaf"
                checked={ticked[i]}
                onChange={(e) => setTicked((t) => t.map((x, j) => (j === i ? e.target.checked : x)))}
              />
              {c}
            </label>
          ))}
        </fieldset>
      )}

      {emailUnverified && status !== 'approved' && (
        <p className="rounded-lg bg-gold-light px-3 py-2 text-sm text-gold-text">
          Waiting for the seller to verify their email. You can approve after they click the link we emailed them; you can still reject.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {status !== 'approved' && (
          <button
            className="btn-green"
            disabled={pending || emailUnverified || (status === 'pending' && !ticked.every(Boolean))}
            title={emailUnverified ? 'The seller has not verified their email yet' : status === 'pending' && !ticked.every(Boolean) ? 'Tick every check first' : undefined}
            onClick={() => run('approved', '', `${name} is approved. The seller was told on WhatsApp.`)}
          >
            {status === 'suspended' ? 'Reactivate' : 'Approve'}
          </button>
        )}
        {status === 'pending' && !mode && (
          <button className="btn-outline" onClick={() => setMode('rejected')}>
            Reject
          </button>
        )}
        {status === 'approved' && !mode && (
          <button className="btn-outline" onClick={() => setMode('suspended')}>
            Suspend
          </button>
        )}
      </div>

      {mode && (
        <div className="flex flex-col gap-2 rounded-xl bg-cream p-3">
          <p className="text-sm font-medium">Reason (sent to the seller on WhatsApp)</p>
          <div className="flex flex-wrap gap-2">
            {[...(mode === 'rejected' ? REASONS : ['Licence expired', 'Late dispatches', 'Customer complaints']), 'other'].map((r) => (
              <label key={r} className={`flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full border px-3 text-sm ${reason === r ? 'border-maroon bg-white' : 'border-line'}`}>
                <input type="radio" name={`r-${id}`} className="accent-maroon" checked={reason === r} onChange={() => setReason(r)} />
                {r === 'other' ? 'Other: type reason' : r}
              </label>
            ))}
          </div>
          {reason === 'other' && <input className="input" value={other} onChange={(e) => setOther(e.target.value)} placeholder="Type the reason" autoFocus />}
          <div className="flex gap-2">
            <button className="btn-primary" disabled={pending || !note} onClick={() => run(mode, note, mode === 'rejected' ? 'Rejected. The seller was told why.' : 'Suspended. The seller was told why.')}>
              {mode === 'rejected' ? 'Reject seller' : 'Suspend seller'}
            </button>
            <button className="btn-ghost" onClick={() => setMode(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      <ErrorNote msg={error} />
      <OkNote msg={ok} />
    </div>
  );
}
