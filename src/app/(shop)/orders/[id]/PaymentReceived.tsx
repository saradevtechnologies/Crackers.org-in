'use client';

import { dateTime, inr } from '@/lib/format';
import { useT } from '@/components/Lang';

/**
 * Shown once the customer has submitted their payment details: what we received and what happens next.
 * The QR code and the form are hidden; "Change" reopens the form for a wrong UTR or a missing screenshot.
 */
export function PaymentReceived({
  amount,
  refLabel,
  refValue,
  hasProof,
  submittedAt,
  onEdit,
}: {
  amount: number;
  refLabel: string;
  refValue: string;
  hasProof: boolean;
  submittedAt: string | null;
  onEdit: () => void;
}) {
  const t = useT();
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-leaf/30 bg-leaf-light/60 p-5" aria-live="polite">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-leaf text-lg text-white" aria-hidden="true">
          ✓
        </span>
        <div>
          <h2 className="text-lg font-semibold text-leaf-dark">{t('pay.gotTitle')}</h2>
          <p className="text-sm text-[#2F4A3A]">{t('pay.gotBody')}</p>
        </div>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl bg-white p-4 text-sm">
        <dt className="text-muted">{t('pay.amount')}</dt>
        <dd className="font-semibold">{inr(amount)}</dd>
        <dt className="text-muted">{refLabel}</dt>
        <dd className="break-all font-mono font-semibold">{refValue}</dd>
        <dt className="text-muted">{t('pay.gotProof')}</dt>
        <dd className="font-medium">{hasProof ? `✓ ${t('pay.gotProofYes')}` : t('pay.gotProofNo')}</dd>
        {submittedAt && (
          <>
            <dt className="text-muted">{t('pay.gotAt')}</dt>
            <dd>{dateTime(submittedAt)}</dd>
          </>
        )}
      </dl>
      <p className="flex items-center gap-2 text-xs text-muted">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-leaf opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-leaf" />
        </span>
        {t('pay.gotLive')}
      </p>
      <button type="button" onClick={onEdit} className="w-fit text-sm font-medium text-maroon underline-offset-2 hover:underline">
        {t('pay.gotChange')}
      </button>
    </section>
  );
}
