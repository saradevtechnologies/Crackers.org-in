import 'server-only';
import { unstable_cache } from 'next/cache';
import { createClient } from '@supabase/supabase-js';
import { BUSINESS, businessAddress } from '@/lib/business';

/** Contact details shown on /contact and used by the WhatsApp button. Edited in Admin → Settings → Contact details. */
export interface ContactInfo {
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  hours: string;
  /** Google Maps embed link or "lat,lng"; empty = map of the address. */
  map: string;
}

export const CONTACT_KEYS = ['contact_phone', 'contact_whatsapp', 'contact_email', 'contact_address', 'contact_hours', 'contact_map'] as const;
export const CONTACT_TAG = 'contact-settings';

/** Used until 0016 has run, or when a value is left empty. */
export const CONTACT_DEFAULTS: ContactInfo = {
  phone: BUSINESS.phones[0],
  whatsapp: BUSINESS.phones[0],
  email: BUSINESS.email,
  address: businessAddress,
  hours: 'Monday to Saturday, 9:30 AM to 7:00 PM',
  map: '',
};

export function contactFromRows(rows: { key: string; value: unknown }[] | null | undefined): ContactInfo {
  const get = (k: string) => {
    const v = rows?.find((r) => r.key === k)?.value;
    return typeof v === 'string' ? v.trim() : '';
  };
  return {
    phone: get('contact_phone') || CONTACT_DEFAULTS.phone,
    whatsapp: get('contact_whatsapp') || get('contact_phone') || CONTACT_DEFAULTS.whatsapp,
    email: get('contact_email') || CONTACT_DEFAULTS.email,
    address: get('contact_address') || CONTACT_DEFAULTS.address,
    hours: get('contact_hours') || CONTACT_DEFAULTS.hours,
    map: get('contact_map'),
  };
}

/**
 * Public contact details, cached for 5 minutes (and refreshed at once when an owner saves them),
 * so the WhatsApp button on every page doesn't add a database round trip. Public settings only (anon key).
 */
export const getContact = unstable_cache(
  async (): Promise<ContactInfo> => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return CONTACT_DEFAULTS;
    const db = createClient(url, key, { auth: { persistSession: false } });
    const { data, error } = await db.from('app_settings').select('key, value').in('key', [...CONTACT_KEYS]);
    return error ? CONTACT_DEFAULTS : contactFromRows(data);
  },
  ['contact-settings'],
  { revalidate: 300, tags: [CONTACT_TAG] },
);

/** Digits for wa.me / tel: with the India code, e.g. "919383999222". */
export function intlDigits(n: string) {
  const d = n.replace(/\D/g, '');
  return d.length === 10 ? `91${d}` : d;
}

/** "93839 99222" for 10-digit Indian numbers; anything else as typed. */
export function prettyPhone(n: string) {
  const d = n.replace(/\D/g, '');
  const ten = d.length === 12 && d.startsWith('91') ? d.slice(2) : d;
  return ten.length === 10 ? `+91 ${ten.slice(0, 5)} ${ten.slice(5)}` : n;
}

/** Google Maps iframe src: the saved embed link, saved coordinates, or the address. No API key needed. */
export function mapEmbedSrc(c: ContactInfo) {
  if (/^https:\/\/(www\.)?google\.[a-z.]+\/maps\/embed/.test(c.map)) return c.map;
  const q = c.map || c.address;
  return `https://www.google.com/maps?q=${encodeURIComponent(q)}&output=embed`;
}

export function mapLink(c: ContactInfo) {
  const q = c.map && !c.map.startsWith('http') ? c.map : c.address;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}
