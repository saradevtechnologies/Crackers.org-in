'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { useConfirm, useToast } from '@/components/Feedback';
import { deleteSellerCompletely } from '../../actions';

/** Owners only: delete a (test) shop and its login. Step 1: optional reason. Step 2: type the shop ID. */
export function DeleteSeller({ sellerId, shopId, company, hasOrders }: { sellerId: string; shopId: string; company: string; hasOrders: boolean }) {
  const router = useRouter();
  const ask = useConfirm();
  const toast = useToast();
  const [pending, start] = useTransition();

  const run = async () => {
    const reason = await ask({
      title: `Delete ${company}: reason`,
      body: <p>Step 1 of 2. The reason is kept in the activity log. You can leave it empty.</p>,
      input: { label: 'Reason for deleting (optional)', placeholder: 'For example: test shop', multiline: true, optional: true },
      confirmLabel: 'Next',
    });
    if (typeof reason !== 'string') return;
    const typed = await ask({
      title: `Delete ${company} for ever?`,
      body: (
        <p>
          Step 2 of 2. Everything for Shop <strong>{shopId}</strong> is removed, including the seller&apos;s login. This can&apos;t be undone.
        </p>
      ),
      input: { label: `Type the Shop ID ${shopId} to confirm`, placeholder: shopId, mustMatch: shopId },
      confirmLabel: 'Delete for ever',
      tone: 'danger',
    });
    if (typeof typed !== 'string') return;
    start(async () => {
      const r = await deleteSellerCompletely(sellerId, typed, reason);
      if (r.error) return toast({ text: r.error, tone: 'error' });
      // Back to the sellers list; the deleted seller's page no longer exists.
      router.replace(`/admin/sellers?deleted=${encodeURIComponent(shopId)}`);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-maroon/30 bg-maroon-light/40 p-5">
      <div>
        <p className="font-semibold text-maroon-dark">Delete this seller completely</p>
        <p className="mt-1 text-sm text-muted">
          For test shops. Removes the shop, its products, licence and photos, and the seller&apos;s login, so the same email and mobile can be
          used again. This can&apos;t be undone.
        </p>
      </div>
      {hasOrders ? (
        <p className="text-sm text-muted">This shop has orders, so it can&apos;t be deleted. Suspend it instead.</p>
      ) : (
        <button type="button" className="btn-ghost min-h-[44px] w-fit border-maroon/40 text-maroon" disabled={pending} onClick={run}>
          {pending ? 'Deleting…' : 'Delete seller'}
        </button>
      )}
    </div>
  );
}
