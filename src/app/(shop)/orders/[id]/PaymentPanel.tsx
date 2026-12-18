'use client';

import QRCode from 'qrcode';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { createClient } from '@/lib/supabase/client';
import { inr } from '@/lib/format';
import { upiLink } from '@/lib/upi';
import { skyShots } from '@/lib/effects';
import { ErrorNote } from '@/components/ui';
import { submitPayment } from './actions';
import { PaymentReceived } from './PaymentReceived';
import { readUtrFromImage } from '@/lib/ocr-utr';

export function PaymentPanel({
  orderId,
  orderNo,
  amount,
  submittedUtr,
  hasProof = false,
  submittedAt = null,
}: {
  orderId: string;
  orderNo: string;
  amount: number;
  submittedUtr: string | null;
  hasProof?: boolean;
  submittedAt?: string | null;
}) {
  const router = useRouter();
  const [qr, setQr] = useState<string | null>(null);
  const [utr, setUtr] = useState(submittedUtr ?? '');
  const [file, setFile] = useState<File | null>(null);
  // Reading the UTR from the screenshot: idle → reading → found / missed. Typing always works and wins.
  const [scan, setScan] = useState<'idle' | 'reading' | 'found' | 'missed'>('idle');
  const typed = useRef(false);
  const scanId = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(!!submittedUtr);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState({ utr: submittedUtr ?? '', proof: hasProof, at: submittedAt });
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const link = upiLink(amount, orderNo);

  useEffect(() => {
    QRCode.toDataURL(link, { width: 240, margin: 1, color: { dark: '#1E2A44', light: '#FFFFFF' } }).then(setQr);
  }, [link]);

  const pick = (f: File | null) => {
    setFile(f);
    if (!f) return setScan('idle');
    // Don't overwrite a UTR the customer already typed.
    if (typed.current && utr.trim()) return;
    const id = ++scanId.current;
    typed.current = false;
    setScan('reading');
    readUtrFromImage(f).then((found) => {
      if (id !== scanId.current) return; // a newer screenshot was picked
      if (typed.current) return setScan('idle');
      if (found) {
        setUtr(found);
        setScan('found');
      } else setScan('missed');
    });
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const clean = utr.replace(/\s/g, '');
    if (!/^\d{12}$/.test(clean)) return setError('The UTR is a 12-digit number. Find it under payment details in your UPI app.');
    start(async () => {
      let proofPath: string | null = null;
      if (file) {
        if (file.size > 5 * 1024 * 1024) return setError('Screenshot must be under 5 MB.');
        const supabase = createClient();
        const { data: auth } = await supabase.auth.getUser();
        const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
        proofPath = `${auth.user?.id}/${orderId}-${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage.from('payment-proofs').upload(proofPath, file);
        if (upErr) return setError('Could not upload the screenshot. Try again or submit without it.');
      }
      const res = await submitPayment(orderId, clean, proofPath);
      if (res.error) return setError(res.error);
      if (!done) skyShots(1);
      setSaved((s) => ({ utr: clean, proof: s.proof || !!proofPath, at: new Date().toISOString() }));
      setFile(null);
      setScan('idle');
      setDone(true);
      setEditing(false);
      router.refresh();
    });
  };

  // Submitted: show what we received instead of the QR code and form.
  if (done && !editing)
    return (
      <PaymentReceived amount={amount} refLabel="UPI transaction ID (UTR)" refValue={saved.utr} hasProof={saved.proof} submittedAt={saved.at} onEdit={() => setEditing(true)} />
    );

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-5">
      {editing && (
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Change payment details</h2>
          <button type="button" className="text-sm text-muted underline" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </div>
      )}
      <div className={`flex flex-col items-center gap-2 text-center ${editing ? 'hidden' : ''}`}>
        <p className="text-sm text-muted">Amount to pay</p>
        <p className="text-3xl font-semibold">{inr(amount)}</p>
        {qr ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qr} alt={`UPI QR code to pay ${inr(amount)}`} width={200} height={200} className="rounded-xl border border-line" />
        ) : (
          <div className="h-[200px] w-[200px] rounded-xl border border-line" />
        )}
        <a href={link} className="btn-ghost md:hidden">
          Open UPI app
        </a>
        <p className="text-xs text-[#4A4238]">
          UPI ID: {process.env.NEXT_PUBLIC_UPI_ID} · Note: {orderNo}
        </p>
      </div>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="utr" className="text-sm font-medium">
            UPI transaction ID (UTR)
          </label>
          <input
            id="utr"
            className="input"
            inputMode="numeric"
            placeholder="12-digit number, e.g. 412345678901"
            value={utr}
            onChange={(e) => {
              typed.current = true;
              setUtr(e.target.value);
            }}
          />
          {scan === 'reading' && <p className="text-xs text-muted" aria-live="polite">Reading the UTR from your screenshot… you can also type it.</p>}
          {scan === 'found' && <p className="text-xs text-leaf-dark" aria-live="polite">✓ Filled in from your screenshot. Please check it matches your UPI app.</p>}
          {scan === 'missed' && <p className="text-xs text-muted" aria-live="polite">Couldn&apos;t read the UTR from the screenshot. Please type it.</p>}
        </div>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
        <button type="button" className="btn-ghost border-dashed" onClick={() => fileRef.current?.click()}>
          {file ? `Screenshot: ${file.name}` : 'Upload payment screenshot (optional, fills the UTR for you)'}
        </button>
        <ErrorNote msg={error} />
        <button className="btn-primary" disabled={pending}>
          {pending ? 'Submitting…' : done ? 'Save changes' : "I've paid, submit"}
        </button>
      </form>
    </section>
  );
}
