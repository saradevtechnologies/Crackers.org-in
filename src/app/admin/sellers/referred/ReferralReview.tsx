'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ActionButton } from '@/components/ActionButton';
import { useToast } from '@/components/Feedback';
import { approveReferred, rejectReferred } from './actions';

const CHECKS = ['Licence copy is clear and readable', 'Licence number matches the copy', 'Licence is not expired', 'GSTIN looks valid and matches the shop'];

export function ReferralReview({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const toast = useToast();
  const [ticked, setTicked] = useState(CHECKS.map(() => false));
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-3">
      <fieldset className="flex flex-col gap-1.5 rounded-xl bg-cream p-3">
        <legend className="px-1 text-sm font-semibold">Before approving</legend>
        {CHECKS.map((c, i) => (
          <label key={c} className="flex min-h-[36px] items-center gap-2 text-sm">
            <input type="checkbox" className="h-5 w-5 accent-leaf" checked={ticked[i]} onChange={(e) => setTicked((t) => t.map((x, j) => (j === i ? e.target.checked : x)))} />
            {c}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <button
          className="btn-green"
          disabled={pending || !ticked.every(Boolean)}
          onClick={() =>
            start(async () => {
              const r = await approveReferred(id);
              if ('error' in r) return toast({ text: r.error ?? 'Could not approve.', tone: 'error' });
              toast(`${name} is approved as Shop ${r.shopId}.${r.invited ? ' The invite email was sent.' : ' The email was not sent: use Login help on the seller page.'}`);
              router.push(`/admin/sellers/${r.sellerId}`);
              router.refresh();
            })
          }
        >
          {pending ? 'Approving…' : 'Approve and send invite'}
        </button>
        <ActionButton
          action={rejectReferred.bind(null, id)}
          label="Reject"
          className="btn-outline"
          confirm={`Reject ${name}?`}
          askReason="Reason (emailed to the new shop, not the referrer)"
          reasons={['Licence copy unclear', 'Licence expired', "GSTIN doesn't match", 'Licence number does not match']}
          danger
          done="Rejected"
        />
      </div>
    </div>
  );
}
