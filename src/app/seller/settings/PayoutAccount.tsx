'use client';

import { useState, useTransition } from 'react';
import { ErrorNote, Field } from '@/components/ui';
import { ActionButton } from '@/components/ActionButton';
import { useToast } from '@/components/Feedback';
import type { PayoutAccountRequest, Seller } from '@/lib/types';
import { cancelPayoutChange, requestPayoutChange } from './actions';

function describe(name: string | null, number: string | null, ifsc: string | null, upi: string | null) {
  const bank = number ? `${name ?? ''} · A/c ••••${number.slice(-4)} · ${ifsc ?? ''}` : null;
  return [bank, upi ? `UPI ${upi}` : null].filter(Boolean).join('  |  ') || 'Not added yet';
}

/** Current payout account (read-only), any pending change, and a form to request a new one. */
export function PayoutAccount({ seller, pending }: { seller: Seller; pending: PayoutAccountRequest | null }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const toast = useToast();

  return (
    <section className="mt-4 flex flex-col gap-3 rounded-2xl border border-line bg-white p-5">
      <div>
        <h2 className="font-semibold">Payout account</h2>
        <p className="text-sm text-muted">We pay your sales (minus commission) here every week.</p>
      </div>
      <p className="rounded-xl bg-cream/60 px-3 py-2 text-sm">
        <span className="text-muted">Current: </span>
        {describe(seller.payout_account_name, seller.payout_account_number, seller.payout_ifsc, seller.upi_id)}
      </p>

      {pending ? (
        <div className="flex flex-col gap-2 rounded-xl border border-gold/50 bg-gold-light px-3 py-3 text-sm text-gold-text">
          <p>
            <strong>Change waiting for approval:</strong> {describe(pending.account_name, pending.account_number, pending.ifsc, pending.upi_id)}
          </p>
          <p className="text-xs">Our team will call your registered number to confirm it. Until then payouts go to your current account.</p>
          <div>
            <ActionButton
              action={() => cancelPayoutChange()}
              label="Cancel this request"
              className="btn-ghost min-h-[40px]"
              confirm="Cancel the payout account change?"
              confirmLabel="Cancel request"
              done="Request cancelled"
              danger
            />
          </div>
        </div>
      ) : !open ? (
        <div>
          <button type="button" className="btn-ghost min-h-[44px]" onClick={() => setOpen(true)}>
            Request a change
          </button>
        </div>
      ) : (
        <form
          className="grid gap-3 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            setError(null);
            start(async () => {
              const r = await requestPayoutChange({
                name: String(f.get('acc_name') ?? ''),
                number: String(f.get('acc_no') ?? ''),
                ifsc: String(f.get('ifsc') ?? ''),
                upi: String(f.get('upi') ?? ''),
              });
              if (r.error) return setError(r.error);
              setOpen(false);
              toast('Request sent. We will confirm it with you before it is used.');
            });
          }}
        >
          <Field label="Account name" name="acc_name" defaultValue={seller.payout_account_name ?? ''} />
          <Field label="Account number" name="acc_no" inputMode="numeric" autoComplete="off" />
          <Field label="IFSC" name="ifsc" maxLength={11} className="input font-mono uppercase" defaultValue={seller.payout_ifsc ?? ''} />
          <Field label="UPI ID (optional)" name="upi" placeholder="shopname@okbank" defaultValue={seller.upi_id ?? ''} />
          <p className="text-xs text-muted sm:col-span-3">
            For your safety, changes are checked by our team before any payout goes there, and we alert your registered WhatsApp number.
          </p>
          <div className="sm:col-span-3">
            <ErrorNote msg={error} />
          </div>
          <div className="flex gap-2 sm:col-span-3">
            <button className="btn-primary min-h-[44px]" disabled={busy}>
              {busy ? 'Sending…' : 'Send for approval'}
            </button>
            <button type="button" className="btn-ghost min-h-[44px]" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
