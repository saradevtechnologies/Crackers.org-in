'use client';

import { useRouter } from 'next/navigation';
import { ActionButton } from '@/components/ActionButton';
import { deleteSellerCompletely } from '../../actions';

/** Owners only: delete a (test) shop and its login completely. Asks for the shop ID to be typed. */
export function DeleteSeller({ sellerId, shopId, company, hasOrders }: { sellerId: string; shopId: string; company: string; hasOrders: boolean }) {
  const router = useRouter();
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
        <ActionButton
          action={(typed) => deleteSellerCompletely(sellerId, typed)}
          label="Delete seller"
          className="btn-ghost min-h-[44px] w-fit border-maroon/40 text-maroon"
          confirm={`Delete ${company} completely?`}
          confirmBody={
            <p className="text-sm">
              Everything for Shop <strong>{shopId}</strong> is removed, including the seller&apos;s login. This can&apos;t be undone.
            </p>
          }
          askReason={`Type the shop ID (${shopId}) to confirm`}
          confirmLabel="Delete for ever"
          done={`Shop ${shopId} deleted.`}
          onDone={() => {
            // Back to the sellers list; the deleted seller's page no longer exists.
            router.replace(`/admin/sellers?deleted=${encodeURIComponent(shopId)}`);
            router.refresh();
          }}
          danger
        />
      )}
    </div>
  );
}
