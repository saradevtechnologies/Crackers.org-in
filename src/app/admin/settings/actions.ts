'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { CONTACT_TAG } from '@/lib/contact';
import { createClient } from '@/lib/supabase/server';
import { errMsg } from '@/lib/format';
import { GSTIN_RE, IFSC_RE } from '@/lib/validate';

export async function saveSettings(input: {
  bulkMin: string;
  siteUrl: string;
  commission: string;
  lateDispatch: string;
  reminderDays: string;
  autoConfirmDays: string;
  issueHours: string;
  invoice: { name: string; gstin: string; address: string; phone: string; email: string; prefix: string };
  bank: { account_name: string; account_number: string; account_number2: string; ifsc: string; bank: string; branch: string };
}) {
  const min = Number(input.bulkMin);
  if (!Number.isInteger(min) || min < 1) return { error: 'Minimum bulk order must be a whole number of rupees, at least 1.' };

  const b = input.bank;
  const any = [b.account_name, b.account_number, b.ifsc, b.bank, b.branch].some(Boolean);
  if (any) {
    if (!b.account_name || !b.account_number || !b.ifsc || !b.bank) return { error: 'Fill in account name, account number, IFSC and bank.' };
    if (!/^\d{6,20}$/.test(b.account_number)) return { error: 'Account number should be 6 to 20 digits.' };
    if (b.account_number !== b.account_number2) return { error: "The two account numbers don't match. Type them again." };
    if (!IFSC_RE.test(b.ifsc)) return { error: 'IFSC is 11 characters, like SBIN0001234 (5th character is zero).' };
  }
  const commission = Number(input.commission || 0);
  if (!(commission >= 0 && commission <= 100)) return { error: 'Commission must be between 0 and 100%.' };
  const lateDispatch = Number(input.lateDispatch);
  if (!Number.isInteger(lateDispatch) || lateDispatch < 1) return { error: 'Late threshold must be whole days, at least 1.' };
  const reminderDays = Number(input.reminderDays);
  const autoConfirmDays = Number(input.autoConfirmDays);
  const issueHours = Number(input.issueHours);
  if (![reminderDays, autoConfirmDays, issueHours].every(Number.isInteger)) return { error: 'Delivery settings must be whole numbers.' };
  if (reminderDays < 1 || autoConfirmDays > 60) return { error: 'Reminder day: at least 1. Auto-confirm day: at most 60.' };
  if (autoConfirmDays < reminderDays + 2) return { error: 'Auto-confirm must be at least 2 days after the first reminder, so both reminders go out first.' };
  if (issueHours < 1 || issueHours > 240) return { error: 'Problem window: 1 to 240 hours.' };
  const inv = input.invoice;
  if (!inv.name) return { error: 'Enter the business name for invoices.' };
  if (inv.gstin && !GSTIN_RE.test(inv.gstin)) return { error: 'Invoice GSTIN has 15 letters and numbers, like 33ABCDE1234F1Z5.' };
  if (!/^[A-Z0-9]{1,8}$/.test(inv.prefix || 'CRK')) return { error: 'Invoice prefix: up to 8 letters or numbers, no spaces.' };
  const site = input.siteUrl.replace(/\/$/, '');
  if (site && !/^https?:\/\/[^\s/]+/.test(site)) return { error: 'Site URL must start with https://' };

  const supabase = createClient();
  const rows = [
    { key: 'bulk_min_order', value: min, scope: 'public', updated_at: new Date().toISOString() },
    {
      key: 'bulk_bank_details',
      value: { account_name: b.account_name, account_number: b.account_number, ifsc: b.ifsc, bank: b.bank, branch: b.branch },
      scope: 'bulk',
      updated_at: new Date().toISOString(),
    },
    { key: 'invoice_business', value: { ...inv, prefix: inv.prefix || 'CRK' }, scope: 'admin', updated_at: new Date().toISOString() },
    { key: 'commission_percent', value: commission, scope: 'admin', updated_at: new Date().toISOString() },
    { key: 'late_dispatch_days', value: lateDispatch, scope: 'admin', updated_at: new Date().toISOString() },
    { key: 'delivery_reminder_days', value: reminderDays, scope: 'admin', updated_at: new Date().toISOString() },
    { key: 'delivery_auto_confirm_days', value: autoConfirmDays, scope: 'admin', updated_at: new Date().toISOString() },
    { key: 'delivery_issue_window_hours', value: issueHours, scope: 'admin', updated_at: new Date().toISOString() },
    ...(site ? [{ key: 'site_url', value: site, scope: 'public', updated_at: new Date().toISOString() }] : []),
  ];
  // RLS: only owners can insert/update app_settings.
  const { error } = await supabase.from('app_settings').upsert(rows);
  if (error) return { error: errMsg(error) };
  revalidatePath('/', 'layout');
  return { ok: true };
}

/** Contact page details (0016). Owners only, through RLS on app_settings. */
export async function saveContactSettings(input: { phone: string; whatsapp: string; email: string; address: string; hours: string; map: string }) {
  const digits = (v: string) => v.replace(/\D/g, '');
  const phone = input.phone.trim();
  const whatsapp = digits(input.whatsapp).replace(/^91(?=\d{10}$)/, '');
  if (digits(phone).length < 10 || digits(phone).length > 13) return { error: 'Enter a phone number with 10 to 13 digits.' };
  if (!/^[6-9]\d{9}$/.test(whatsapp)) return { error: 'WhatsApp number: 10-digit Indian mobile number.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(input.email.trim())) return { error: 'Enter a valid email.' };
  if (input.address.trim().length < 10) return { error: 'Enter the full address.' };
  if (!input.hours.trim()) return { error: 'Enter the opening hours.' };
  const map = input.map.trim();
  const mapOk = !map || /^-?\d{1,2}(\.\d+)?\s*,\s*-?\d{1,3}(\.\d+)?$/.test(map) || /^https:\/\/(www\.)?google\.[a-z.]+\/maps\/embed\?/.test(map);
  if (!mapOk) return { error: 'Map pin: coordinates like 9.4533,77.8024, or a Google Maps embed link (https://www.google.com/maps/embed?…).' };

  const now = new Date().toISOString();
  const rows = [
    { key: 'contact_phone', value: phone, scope: 'public', updated_at: now },
    { key: 'contact_whatsapp', value: whatsapp, scope: 'public', updated_at: now },
    { key: 'contact_email', value: input.email.trim(), scope: 'public', updated_at: now },
    { key: 'contact_address', value: input.address.trim(), scope: 'public', updated_at: now },
    { key: 'contact_hours', value: input.hours.trim(), scope: 'public', updated_at: now },
    { key: 'contact_map', value: map.replace(/\s+/g, ''), scope: 'public', updated_at: now },
  ];
  const { error } = await createClient().from('app_settings').upsert(rows);
  if (error) return { error: errMsg(error) };
  revalidateTag(CONTACT_TAG);
  revalidatePath('/contact');
  return { ok: true };
}
