import Link from 'next/link';
import { PageHeader } from '@/components/admin/kit';
import { requireOwner } from '@/lib/auth';

import { DEFAULT_BULK_MIN, type BankDetails, type InvoiceBusiness } from '@/lib/settings';
import { SettingsForm } from './SettingsForm';

export const metadata = { title: 'Settings' };

export default async function AdminSettings() {
  const { supabase } = await requireOwner();
  const { data } = await supabase.from('app_settings').select('key, value');
  const get = (k: string) => data?.find((r) => r.key === k)?.value;
  return (
    <div className="max-w-2xl">
      <PageHeader
        icon="settings"
        title="Settings"
        sub="Bulk order rules and the bank account bulk buyers pay into."
        actions={
          <Link href="/auth/change-password" className="btn-ghost">
            Change my password
          </Link>
        }
      />
      <SettingsForm
        bulkMin={Number(get('bulk_min_order')) || DEFAULT_BULK_MIN}
        bank={(get('bulk_bank_details') as BankDetails | undefined) ?? { account_name: '', account_number: '', ifsc: '', bank: '', branch: '' }}
        siteUrl={String(get('site_url') ?? '')}
        commission={Number(get('commission_percent') ?? 0)}
        lateDispatch={Number(get('late_dispatch_days') ?? 2)}
        lateDelivery={Number(get('late_delivery_days') ?? 10)}
        invoice={(get('invoice_business') as InvoiceBusiness | undefined) ?? { name: 'crackers.org.in', gstin: '', address: '', phone: '', email: '', prefix: 'CRK' }}
      />
    </div>
  );
}
