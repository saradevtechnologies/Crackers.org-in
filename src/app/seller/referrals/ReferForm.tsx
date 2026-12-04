'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { DocPicker } from '@/components/DocPicker';
import { ErrorNote, Field } from '@/components/ui';
import { checkReferralField, submitReferral } from './actions';

type Unique = 'email' | 'mobile' | 'gst_number' | 'licence_number';

export function ReferForm() {
  const router = useRouter();
  const [licence, setLicence] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ emailed: boolean } | null>(null);
  const [taken, setTaken] = useState<Partial<Record<Unique, string>>>({});
  const [pending, start] = useTransition();

  const unique = (field: Unique) => ({
    onBlur: async (e: React.FocusEvent<HTMLInputElement>) => {
      const value = e.currentTarget.value;
      const r = value.trim() ? await checkReferralField(field, value) : { error: null };
      setTaken((t) => ({ ...t, [field]: r.error ?? undefined }));
    },
    onChange: () => taken[field] && setTaken((t) => ({ ...t, [field]: undefined })),
  });
  const note = (field: Unique) =>
    taken[field] ? (
      <p role="alert" className="text-sm text-maroon">
        {taken[field]}
      </p>
    ) : null;

  if (done)
    return (
      <div className="flex flex-col gap-3 rounded-2xl border border-leaf/30 bg-leaf-light p-5 text-leaf-dark">
        <p className="text-lg font-semibold">✓ Referral saved</p>
        <p className="text-sm">
          {done.emailed
            ? 'We emailed the shop to confirm. After they say yes, our team checks the details.'
            : 'The confirmation email could not be sent. Use Resend email in the list below.'}
        </p>
        <button
          className="btn-ghost w-fit"
          onClick={() => {
            setDone(null);
            setLicence(null);
            setTaken({});
          }}
        >
          Refer another
        </button>
      </div>
    );

  return (
    <form
      className="grid gap-4 rounded-2xl border border-line bg-white p-5 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        if (licence) f.set('licence', licence);
        start(async () => {
          setError(null);
          const r = await submitReferral(f);
          if ('error' in r) return setError(r.error ?? 'Could not save the referral.');
          setDone({ emailed: r.emailed });
          router.refresh();
        });
      }}
    >
      <Field label="Shop / company name" name="company_name" required />
      <Field label="Owner name" name="owner_name" required autoComplete="off" />
      <div className="flex flex-col gap-1.5">
        <Field label="Mobile number (10 digits)" name="mobile" required inputMode="numeric" maxLength={14} {...unique('mobile')} />
        {note('mobile')}
      </div>
      <div className="flex flex-col gap-1.5">
        <Field label="Email" name="email" type="email" required hint="The confirmation and the login invite go here." {...unique('email')} />
        {note('email')}
      </div>
      <div className="flex flex-col gap-1.5 sm:col-span-2">
        <label htmlFor="address" className="text-sm font-medium">
          Shop address
        </label>
        <textarea id="address" name="address" rows={2} className="input" required />
      </div>
      <div className="flex flex-col gap-1.5">
        <Field label="GSTIN" name="gst_number" required maxLength={15} placeholder="33ABCDE1234F1Z5" className="input font-mono uppercase" {...unique('gst_number')} />
        {note('gst_number')}
      </div>
      <div className="flex flex-col gap-1.5">
        <Field label="Licence number" name="licence_number" required {...unique('licence_number')} />
        {note('licence_number')}
      </div>
      <Field label="Licence valid until" name="licence_expiry" type="date" required />
      <div className="sm:col-span-2">
        <DocPicker id="licence_file" label="Licence copy" file={licence} onChange={setLicence} hint="PDF, JPG or PNG, up to 5 MB" />
      </div>
      <label className="flex items-start gap-3 text-sm sm:col-span-2">
        <input type="checkbox" name="confirm" required className="mt-0.5 h-5 w-5 accent-maroon" />
        The shop agreed to be referred. crackers.org.in will email them with my shop name to confirm.
      </label>
      <div className="sm:col-span-2">
        <ErrorNote msg={error} />
      </div>
      <button className="btn-primary min-h-[48px] sm:col-span-2" disabled={pending || Object.values(taken).some(Boolean)}>
        {pending ? 'Saving…' : 'Send referral'}
      </button>
    </form>
  );
}
