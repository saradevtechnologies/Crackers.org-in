'use client';

import { useState, useTransition } from 'react';
import { ErrorNote, Field } from '@/components/ui';
import { useToast } from '@/components/Feedback';
import type { ContactInfo } from '@/lib/contact';
import { saveContactSettings } from './actions';

/** Contact details shown on /contact and used by the floating WhatsApp button. */
export function ContactSettings({ value }: { value: ContactInfo }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toast = useToast();

  return (
    <form
      id="contact"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const g = (k: string) => String(f.get(k) ?? '').trim();
        start(async () => {
          setError(null);
          const r = await saveContactSettings({
            phone: g('c_phone'),
            whatsapp: g('c_whatsapp'),
            email: g('c_email'),
            address: g('c_address'),
            hours: g('c_hours'),
            map: g('c_map'),
          });
          if (r.error) return setError(r.error);
          toast('Contact details saved');
        });
      }}
      className="mt-6 flex flex-col gap-4 rounded-2xl border border-line bg-white p-5 shadow-soft"
    >
      <div>
        <h2 className="text-lg font-semibold">Contact details</h2>
        <p className="text-sm text-muted">Shown on the Contact page. The WhatsApp number is also used by the green WhatsApp button on every page.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Phone" name="c_phone" defaultValue={value.phone} required inputMode="tel" hint="10-digit mobile or landline with STD code" />
        <Field label="WhatsApp number" name="c_whatsapp" defaultValue={value.whatsapp} required inputMode="tel" hint="10 digits; +91 is added for you" />
        <Field label="Email" name="c_email" type="email" defaultValue={value.email} required />
        <Field label="Opening hours" name="c_hours" defaultValue={value.hours} required maxLength={120} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="c_address" className="text-sm font-medium">
          Address
        </label>
        <textarea id="c_address" name="c_address" rows={2} className="input" defaultValue={value.address} required maxLength={300} />
      </div>
      <Field
        label="Map pin (optional)"
        name="c_map"
        defaultValue={value.map}
        maxLength={1000}
        placeholder="9.4533,77.8024  or  https://www.google.com/maps/embed?pb=…"
        hint="Leave empty to show the address on the map. For an exact pin: in Google Maps, right-click your shop and copy the coordinates, or use Share → Embed a map and paste the link inside src=&quot;…&quot;."
      />
      <ErrorNote msg={error} />
      <button className="btn-primary min-h-[44px] w-fit" disabled={pending}>
        {pending ? 'Saving…' : 'Save contact details'}
      </button>
    </form>
  );
}
