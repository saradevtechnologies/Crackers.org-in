'use client';

import { useState, useTransition } from 'react';
import { createClient } from '@/lib/supabase/client';
import { ErrorNote } from '@/components/ui';
import { ScanParcel } from '@/components/ScanParcel';
import { ISSUE_TYPES } from '@/lib/delivery-messages';
import { confirmByCode, reportDeliveryIssue, requestDeliveryCode, verifyDeliveryCodeAction } from './delivery-actions';

/**
 * Per shop's parcel on the customer's order page (0020).
 * Dispatched: scan the QR, or "QR damaged? Get code" (OTP → handover code → Confirm received).
 * Delivered: "Report a problem" within the window.
 */
export function DeliveryPanel({
  orderId,
  subId,
  status,
  issueStatus,
  issueUntil,
}: {
  orderId: string;
  subId: string;
  status: 'dispatched' | 'delivered';
  issueStatus: 'none' | 'open' | 'resolved';
  /** ISO time until which a problem can be reported; null when the window has passed. */
  issueUntil: string | null;
}) {
  const [mode, setMode] = useState<null | 'code' | 'report'>(null);
  const [step, setStep] = useState<'ask' | 'verify' | 'show'>('ask');
  const [handover, setHandover] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<{ error?: string; ok?: boolean; handoverCode?: string }>, next?: (r: { handoverCode?: string }) => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (r.error) setError(r.error);
      else next?.(r);
    });

  if (issueStatus === 'open') {
    return <p className="rounded-xl bg-[#FCEBEB] p-3 text-sm text-[#8A1717]">You reported a problem with this parcel. Our team will contact you.</p>;
  }

  if (status === 'dispatched') {
    return (
      <div className="flex flex-col gap-3 rounded-xl border-2 border-leaf/40 bg-[#EEF7EF] p-3 text-sm">
        <p>
          <span className="font-semibold">Collecting at the lorry office?</span> Give the LR number, show your mobile number, then scan the QR code on
          the box. Show the code that appears to the staff.
        </p>
        <ScanParcel />
        {mode !== 'code' ? (
          <button type="button" className="w-fit text-sm font-medium text-maroon underline" onClick={() => setMode('code')}>
            QR damaged? Get code
          </button>
        ) : (
          <div className="flex flex-col gap-2 rounded-lg bg-white p-3">
            {step === 'ask' && (
              <>
                <p>We&apos;ll send a code to the mobile number on this order.</p>
                <button type="button" className="btn-ghost min-h-[44px] w-fit" disabled={pending} onClick={() => run(() => requestDeliveryCode(subId), () => setStep('verify'))}>
                  {pending ? 'Sending…' : 'Send code'}
                </button>
              </>
            )}
            {step === 'verify' && (
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const code = String(new FormData(e.currentTarget).get('otp') ?? '');
                  run(() => verifyDeliveryCodeAction(subId, code), (r) => {
                    setHandover(r.handoverCode ?? '');
                    setStep('show');
                  });
                }}
              >
                <label className="flex flex-col gap-1 font-medium">
                  6-digit code
                  <input name="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="input h-11 w-36 tracking-widest" required />
                </label>
                <button className="btn-primary min-h-[44px]" disabled={pending}>
                  Verify
                </button>
              </form>
            )}
            {step === 'show' && (
              <div className="flex flex-col gap-2">
                <p>Show this handover code to the lorry office staff. It must match the code on the LR.</p>
                <p className="num text-4xl font-bold tracking-[0.4em] text-navy">{handover}</p>
                <button type="button" className="btn-green min-h-[44px] w-fit" disabled={pending} onClick={() => run(() => confirmByCode(orderId, subId))}>
                  {pending ? 'Saving…' : 'Confirm received'}
                </button>
              </div>
            )}
          </div>
        )}
        <ErrorNote msg={error} />
      </div>
    );
  }

  if (!issueUntil || new Date(issueUntil).getTime() < Date.now()) return null;
  return (
    <div className="flex flex-col gap-2 text-sm">
      {mode !== 'report' ? (
        <button type="button" className="w-fit font-medium text-maroon underline" onClick={() => setMode('report')}>
          Something wrong? Report a problem
        </button>
      ) : (
        <form
          className="flex flex-col gap-2 rounded-xl border border-line bg-white p-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const photo = f.get('photo') as File | null;
            run(async () => {
              let path: string | null = null;
              if (photo && photo.size) {
                if (photo.size > 5 * 1024 * 1024) return { error: 'Photo must be under 5 MB.' };
                const supabase = createClient();
                const { data: auth } = await supabase.auth.getUser();
                const ext = (photo.name.split('.').pop() || 'jpg').toLowerCase();
                path = `${auth.user?.id}/${subId}-${Date.now()}.${ext}`;
                const up = await supabase.storage.from('delivery-issues').upload(path, photo);
                if (up.error) return { error: 'Photo upload failed. Try again.' };
              }
              return reportDeliveryIssue(orderId, subId, String(f.get('type')), String(f.get('note') ?? ''), path);
            });
          }}
        >
          <label className="flex flex-col gap-1 font-medium">
            What went wrong?
            <select name="type" className="input h-11" required defaultValue="">
              <option value="" disabled>
                Choose…
              </option>
              {(['damaged', 'missing_items', 'wrong_items', 'not_received', 'other'] as const).map((k) => (
                <option key={k} value={k}>
                  {ISSUE_TYPES[k].en}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 font-medium">
            Details (optional)
            <textarea name="note" rows={2} maxLength={1000} className="input" />
          </label>
          <label className="font-medium">
            Photo (optional) <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" className="ml-2 text-sm" />
          </label>
          <div className="flex gap-2">
            <button className="btn-outline min-h-[44px]" disabled={pending}>
              {pending ? 'Sending…' : 'Report problem'}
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
