'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { ErrorNote, Field, OkNote } from '@/components/ui';
import { updateProfile } from './actions';

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn-primary" disabled={pending}>
      {pending ? 'Saving…' : label}
    </button>
  );
}

export function ProfileForm({ name, phone, phoneNote, whatsapp }: { name: string; phone: string; phoneNote: string; whatsapp: boolean }) {
  const [state, action] = useFormState(updateProfile, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <h2 className="font-semibold">Contact details</h2>
      <Field label="Full name" name="name" defaultValue={name} required autoComplete="name" />
      <Field label="Mobile number" name="phone" value={phone} readOnly disabled hint={phoneNote} />
      <label className="flex min-h-[44px] items-center gap-3 text-sm">
        <input type="checkbox" name="whatsapp" defaultChecked={whatsapp} className="h-5 w-5 accent-leaf" />
        💬 Send my order details on WhatsApp
      </label>
      <ErrorNote msg={state?.error} />
      <OkNote msg={state?.ok} />
      <Submit label="Save" />
    </form>
  );
}
