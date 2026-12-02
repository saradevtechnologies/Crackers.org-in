'use client';

import Link from 'next/link';
import { useRef, useState, useTransition } from 'react';
import { ErrorNote, Field } from '@/components/ui';
import { MoneyField } from '@/components/MoneyField';
import { DocPicker } from '@/components/DocPicker';
import { addSeller, checkSellerField } from '../../actions';

type Unique = 'email' | 'mobile' | 'gst_number' | 'licence_number';

function Taken({ msg }: { msg?: string }) {
  if (!msg) return null;
  return (
    <p role="alert" className="-mt-2 text-sm text-maroon">
      {msg}
    </p>
  );
}

export function AddSellerForm() {
  const form = useRef<HTMLFormElement>(null);
  const [licence, setLicence] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ sellerId: string; shopId: string; invited: boolean } | null>(null);
  const [pending, start] = useTransition();
  // Live duplicate checks (the server checks again when saving).
  const [taken, setTaken] = useState<Partial<Record<Unique, string>>>({});
  const check = (field: Unique) => async (e: React.FocusEvent<HTMLInputElement>) => {
    const value = e.currentTarget.value;
    const r = value.trim() ? await checkSellerField(field, value) : { error: null };
    setTaken((t) => ({ ...t, [field]: r.error ?? undefined }));
  };
  const clear = (field: Unique) => () => taken[field] && setTaken((t) => ({ ...t, [field]: undefined }));
  const hasClash = Object.values(taken).some(Boolean);

  if (done)
    return (
      <div className="animate-pop flex flex-col gap-3 rounded-2xl border border-leaf/30 bg-leaf-light p-6 text-leaf-dark">
        <p className="text-xl font-semibold">✓ Shop {done.shopId} is ready</p>
        <p className="text-sm">
          The seller can log in at <strong>/login</strong> with their mobile number
          {done.invited ? ', or set a password from the invite email we just sent.' : '.'} A WhatsApp welcome is queued.
        </p>
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/sellers/${done.sellerId}`} className="btn-primary">
            Open the seller
          </Link>
          <button
            className="btn-ghost"
            onClick={() => {
              setDone(null);
              setLicence(null);
              setTaken({});
            }}
          >
            Add another
          </button>
        </div>
      </div>
    );

  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        if (licence) f.set('licence', licence);
        start(async () => {
          setError(null);
          const r = await addSeller(f);
          if (r.error) return setError(r.error);
          setDone({ sellerId: r.sellerId!, shopId: r.shopId!, invited: !!r.invited });
        });
      }}
      className="flex flex-col gap-5"
    >
      <section className="grid gap-4 rounded-2xl border border-line bg-white p-4 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Shop</h2>
        <Field label="Shop / company name" name="company_name" required />
        <Field label="Owner name" name="owner_name" required autoComplete="off" />
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label htmlFor="address" className="text-sm font-medium">
            Shop address
          </label>
          <textarea id="address" name="address" rows={2} className="input" required />
        </div>
        <div className="flex flex-col gap-3">
          <Field label="GSTIN" name="gst_number" required maxLength={15} placeholder="33ABCDE1234F1Z5" className="input font-mono uppercase" onBlur={check('gst_number')} onChange={clear('gst_number')} />
          <Taken msg={taken.gst_number} />
        </div>
        <MoneyField label="Minimum order (₹)" name="min_order" decimals={0} defaultValue={5000} hint="Customers must reach this amount from the shop." />
      </section>

      <section className="grid gap-4 rounded-2xl border border-line bg-white p-4 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Login</h2>
        <div className="flex flex-col gap-3">
          <Field label="Mobile number (10 digits)" name="mobile" required inputMode="numeric" maxLength={14} hint="They log in with this using an SMS code. WhatsApp updates go here too." onBlur={check('mobile')} onChange={clear('mobile')} />
          <Taken msg={taken.mobile} />
        </div>
        <div className="flex flex-col gap-3">
          <Field label="Email (optional)" name="email" type="email" hint="If given, we email an invite to set a password." onBlur={check('email')} onChange={clear('email')} />
          <Taken msg={taken.email} />
        </div>
      </section>

      <section className="grid gap-4 rounded-2xl border border-line bg-white p-4 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Licence & payments</h2>
        <div className="flex flex-col gap-3">
          <Field label="Licence number" name="licence_number" required onBlur={check('licence_number')} onChange={clear('licence_number')} />
          <Taken msg={taken.licence_number} />
        </div>
        <Field label="Licence valid until" name="licence_expiry" type="date" required />
        <div className="sm:col-span-2">
          <DocPicker id="licence_file" label="Licence copy" file={licence} onChange={setLicence} hint="PDF, JPG or PNG, up to 5 MB" />
        </div>
        <Field label="UPI ID (optional)" name="upi_id" placeholder="shopname@okaxis" />
      </section>

      <ErrorNote msg={error} />
      {hasClash && <ErrorNote msg="Fix the details marked in red: another shop already uses them." />}
      <button className="btn-primary min-h-[48px] w-full sm:w-fit" disabled={pending || hasClash}>
        {pending ? 'Creating the shop…' : 'Add seller (approved)'}
      </button>
    </form>
  );
}
