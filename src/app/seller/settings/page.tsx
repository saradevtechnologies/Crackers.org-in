import Link from 'next/link';
import { requireSeller } from '@/lib/auth';
import { PageTitle } from '@/components/ui';
import type { PayoutAccountRequest } from '@/lib/types';
import { SettingsForm } from './SettingsForm';
import { PayoutAccount } from './PayoutAccount';

export default async function SellerSettings() {
  const { seller, supabase } = await requireSeller();
  const { data: pending } = await supabase
    .from('payout_account_requests')
    .select('*')
    .eq('seller_id', seller.id)
    .eq('status', 'pending')
    .maybeSingle();
  return (
    <div className="max-w-2xl">
      <PageTitle title="Shop settings" sub={`Shop ${seller.shop_id} · ${seller.company_name} · GST ${seller.gst_number}`} />
      <SettingsForm seller={seller} />
      <PayoutAccount seller={seller} pending={(pending as PayoutAccountRequest | null) ?? null} />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white p-5">
        <div>
          <p className="font-semibold">Password</p>
          <p className="text-sm text-muted">We email a code to {seller.email || 'your login email'}, then you choose a new password.</p>
        </div>
        <Link href="/auth/change-password" className="btn-ghost min-h-[44px]">
          Change password
        </Link>
      </div>
    </div>
  );
}
