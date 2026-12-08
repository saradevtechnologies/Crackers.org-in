import Link from 'next/link';
import { PageHeader } from '@/components/admin/kit';
import { requireOwner } from '@/lib/auth';

import { BUSINESS, businessAddress } from '@/lib/business';
import { DEFAULT_BULK_MIN, type BankDetails, type InvoiceBusiness } from '@/lib/settings';
import { SettingsForm } from './SettingsForm';
import { ContactSettings } from './ContactSettings';
import { contactFromRows } from '@/lib/contact';

export const metadata = { title: 'Settings' };

/** Empty invoice fields fall back to the business details in src/lib/business.ts. */
function withDefaults(saved: Partial<InvoiceBusiness> | undefined): InvoiceBusiness {
  const d: InvoiceBusiness = {
    name: BUSINESS.name,
    gstin: '',
    address: businessAddress,
    phone: BUSINESS.phones.join(' / '),
    email: BUSINESS.email,
    prefix: 'CRK',
  };
  const out = { ...d };
  for (const k of Object.keys(d) as (keyof InvoiceBusiness)[]) {
    const v = String(saved?.[k] ?? '').trim();
    if (v) out[k] = v;
  }
  return out;
}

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
        delivery={{
          reminderDays: Number(get('delivery_reminder_days') ?? 4),
          autoConfirmDays: Number(get('delivery_auto_confirm_days') ?? 8),
          issueHours: Number(get('delivery_issue_window_hours') ?? 48),
        }}
        invoice={withDefaults(get('invoice_business') as Partial<InvoiceBusiness> | undefined)}
      />
      <ContactSettings value={contactFromRows(data)} />
    </div>
  );
}
