'use client';

import { useState, useTransition } from 'react';
import { ErrorNote, Field, OkNote } from '@/components/ui';
import { MoneyField } from '@/components/MoneyField';
import type { BankDetails, InvoiceBusiness } from '@/lib/settings';
import { saveSettings } from './actions';
import { useToast } from '@/components/Feedback';

export function SettingsForm({
  bulkMin,
  bank,
  siteUrl,
  commission,
  lateDispatch,
  delivery,
  invoice,
}: {
  bulkMin: number;
  bank: BankDetails;
  siteUrl: string;
  commission: number;
  lateDispatch: number;
  /** 0020: reminder day, auto-confirm day (both from dispatch) and hours to report a problem after delivery. */
  delivery: { reminderDays: number; autoConfirmDays: number; issueHours: number };
  invoice: InvoiceBusiness;
}) {
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toast = useToast();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const g = (k: string) => String(f.get(k) ?? '').trim();
        start(async () => {
          setError(null);
          setOk(null);
          const r = await saveSettings({
            bulkMin: g('bulk_min'),
            siteUrl: g('site_url'),
            commission: g('commission'),
            lateDispatch: g('late_dispatch'),
            reminderDays: g('delivery_reminder_days'),
            autoConfirmDays: g('delivery_auto_confirm_days'),
            issueHours: g('delivery_issue_window_hours'),
            invoice: {
              name: g('inv_name'),
              gstin: g('inv_gstin').toUpperCase(),
              address: g('inv_address'),
              phone: g('inv_phone'),
              email: g('inv_email'),
              prefix: g('inv_prefix').toUpperCase(),
            },
            bank: {
              account_name: g('account_name'),
              account_number: g('account_number'),
              account_number2: g('account_number2'),
              ifsc: g('ifsc').toUpperCase(),
              bank: g('bank'),
              branch: g('branch'),
            },
          });
          if (r.error) setError(r.error);
          else {
            setOk('Saved.');
            toast('Settings saved');
          }
        });
      }}
      className="flex flex-col gap-5"
    >
      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5 shadow-soft">
        <h2 className="font-semibold">Bulk orders</h2>
        <MoneyField label="Minimum bulk order (₹, whole rupees)" name="bulk_min" decimals={0} defaultValue={bulkMin} required hint="Applies to the whole order, across all shops." />
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5 shadow-soft">
        <h2 className="font-semibold">Commission and payouts</h2>
        <Field label="Default commission (%)" name="commission" type="number" min={0} max={100} step="0.01" defaultValue={commission} hint="Taken from each shop's sales in the weekly payout. You can set a different rate per shop on the seller's page. Applies to new orders." />
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5 shadow-soft">
        <h2 className="font-semibold">Invoice details</h2>
        <p className="text-sm text-muted">Printed on every invoice. Invoices are issued by you; the shop appears only by its shop ID. Changes apply to new invoices.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Business name" name="inv_name" defaultValue={invoice.name} required />
          <Field label="GSTIN" name="inv_gstin" defaultValue={invoice.gstin} maxLength={15} className="input font-mono uppercase" placeholder="33ABCDE1234F1Z5" />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="inv_address" className="text-sm font-medium">
            Address
          </label>
          <textarea id="inv_address" name="inv_address" rows={2} className="input" defaultValue={invoice.address} />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Phone" name="inv_phone" defaultValue={invoice.phone} />
          <Field label="Email" name="inv_email" type="email" defaultValue={invoice.email} />
          <Field label="Invoice number prefix" name="inv_prefix" defaultValue={invoice.prefix} maxLength={8} hint="e.g. CRK → CRK/2026-27/00001" />
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5 shadow-soft">
        <h2 className="font-semibold">When is an order late?</h2>
        <Field label="Not dispatched after (days)" name="late_dispatch" type="number" min={1} max={30} defaultValue={lateDispatch} />
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5 shadow-soft">
        <h2 className="font-semibold">Delivery (QR scan)</h2>
        <p className="text-sm text-muted">
          Customers confirm by scanning the QR on the box. If they don&apos;t, they get WhatsApp reminders on day X and X + 2 after dispatch,
          and the parcel is marked delivered on day Y (never with an open problem).
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="First reminder: day X" name="delivery_reminder_days" type="number" min={1} max={30} defaultValue={delivery.reminderDays} />
          <Field label="Auto-confirm: day Y" name="delivery_auto_confirm_days" type="number" min={3} max={60} defaultValue={delivery.autoConfirmDays} hint="At least X + 2." />
          <Field label="Problem window (hours)" name="delivery_issue_window_hours" type="number" min={1} max={240} defaultValue={delivery.issueHours} hint="After delivery. Payouts wait for it too." />
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5 shadow-soft">
        <h2 className="font-semibold">Bank details for bulk payments</h2>
        <p className="text-sm text-muted">Shown only to approved bulk buyers on their order page.</p>
        <Field label="Account name" name="account_name" defaultValue={bank.account_name} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Account number" name="account_number" defaultValue={bank.account_number} inputMode="numeric" autoComplete="off" />
          <Field label="Account number again" name="account_number2" defaultValue={bank.account_number} inputMode="numeric" autoComplete="off" hint="Type it twice to avoid mistakes." />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="IFSC" name="ifsc" defaultValue={bank.ifsc} maxLength={11} className="input font-mono uppercase" />
          <Field label="Bank" name="bank" defaultValue={bank.bank} />
          <Field label="Branch" name="branch" defaultValue={bank.branch} />
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5 shadow-soft">
        <h2 className="font-semibold">Website address</h2>
        <Field label="Site URL" name="site_url" defaultValue={siteUrl} placeholder="https://crackers.org.in" hint="Used in WhatsApp messages sent by the database (e.g. the 'apply again' link)." />
      </section>

      <ErrorNote msg={error} />
      <OkNote msg={ok} />
      <div className="sticky bottom-[64px] z-10 -mx-1 flex items-center justify-between gap-3 rounded-2xl border border-line bg-white/95 px-4 py-3 shadow-lift backdrop-blur md:bottom-4">
        <p className="text-sm text-muted">Changes apply as soon as you save.</p>
        <button className="btn-primary min-h-[48px]" disabled={pending}>
          {pending ? 'Saving…' : 'Save settings'}
        </button>
      </div>
    </form>
  );
}
