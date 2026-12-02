'use client';

import { ActionButton } from '@/components/ActionButton';
import { decidePayoutChange } from '../actions';

/** Approve / reject a payout account change. Approving asks the admin to confirm they called the shop. */
export function PayoutRequestActions({ id, shop, phone, account, isOwner }: { id: string; shop: string; phone: string; account: string; isOwner: boolean }) {
  if (!isOwner) return <p className="text-xs text-muted">Only an owner can approve payout accounts.</p>;
  return (
    <div className="flex flex-wrap gap-2">
      <ActionButton
        action={() => decidePayoutChange(id, true, '')}
        label="Approve"
        className="btn-primary min-h-[44px]"
        confirm={`Approve the new payout account for ${shop}?`}
        confirmBody={
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>
              You called the shop on its <strong>registered number {phone}</strong> (not a number given in the request) and they confirmed it.
            </li>
            <li>The account name matches the shop or its owner, ideally checked with a cancelled cheque or passbook photo.</li>
            <li>From now on weekly payouts go to: <strong>{account}</strong></li>
          </ul>
        }
        confirmLabel="Yes, approve"
        done="Approved. The shop was told on WhatsApp."
      />
      <ActionButton
        action={(reason) => decidePayoutChange(id, false, reason)}
        label="Reject"
        className="btn-ghost min-h-[44px]"
        askReason="Reason (sent to the shop)"
        reasons={['The shop did not ask for this change', 'Account name does not match the shop', 'Could not reach the shop to confirm']}
        done="Rejected. The shop was told on WhatsApp."
        danger
      />
    </div>
  );
}
