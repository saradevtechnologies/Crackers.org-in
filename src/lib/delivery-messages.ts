/**
 * Delivery wording used by the app (0020). WhatsApp messages sent by the database live in the
 * message_templates table (supabase/migrations/0020_qr_delivery.sql); add 'ta' / 'hi' rows there.
 * Keep the shapes below ({ en, ta?, hi? }) so translations can be added in one place.
 */
import type { DeliveredVia, IssueType } from '@/lib/types';

type Text = { en: string; ta?: string; hi?: string };

export const DELIVERED_VIA: Record<DeliveredVia, Text> = {
  qr: { en: 'Scanned by customer' },
  code: { en: 'Confirmed by customer (code)' },
  reply: { en: 'Customer replied DELIVERED' },
  support: { en: 'Confirmed by support' },
  auto: { en: 'Auto-confirmed' },
  otp: { en: 'Shop entered pickup OTP (old)' },
  button: { en: 'Customer tapped "I received it" (old)' },
};

export const ISSUE_TYPES: Record<IssueType, Text> = {
  not_received: { en: 'Not received' },
  damaged: { en: 'Box damaged' },
  missing_items: { en: 'Items missing' },
  wrong_items: { en: 'Wrong items' },
  other: { en: 'Something else' },
  reported_by_reply: { en: 'Replied PROBLEM on WhatsApp' },
};

/** Printed on every parcel label (no handover code). */
export const LABEL_TEXT = {
  scan: {
    en: 'Scan with your phone camera to confirm delivery',
    ta: 'டெலிவரியை உறுதிசெய்ய உங்கள் ஃபோன் கேமராவால் ஸ்கேன் செய்யவும்',
    hi: 'डिलीवरी की पुष्टि के लिए अपने फ़ोन कैमरे से स्कैन करें',
  },
  box: { en: 'Box {i} of {n}', ta: 'பெட்டி {i} / {n}', hi: 'बॉक्स {i} / {n}' },
};

/** SMS (DLT): register these exact texts with the operator; {#var#} are the variables in order. */
export const SMS_DLT = {
  sellerPaid:
    'crackers.org.in: Order {#var#} paid. Handover code {#var#} - write it on the LR for the lorry office. Print label in your seller panel.',
  customerReminder:
    'crackers.org.in: Collected parcel for order {#var#} LR {#var#}? Confirm: {#var#} Problem? Call {#var#}. Auto-confirms on {#var#}.',
} as const;

export const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
