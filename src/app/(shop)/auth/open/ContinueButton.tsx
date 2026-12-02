'use client';

import { useEffect, useRef } from 'react';
import { useFormStatus } from 'react-dom';

/**
 * Submits the form by itself as soon as the page opens in a real browser, so the person goes straight on.
 * Link scanners in email apps only fetch the page and don't run this, so they can't use the link up.
 * The button stays as a fallback if scripts are blocked.
 */
export function ContinueButton({ label, pending }: { label: string; pending: string }) {
  const { pending: busy } = useFormStatus();
  const ref = useRef<HTMLButtonElement>(null);
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    ref.current?.form?.requestSubmit();
  }, []);

  return (
    <button ref={ref} className="btn-primary min-h-[52px] w-full text-base" disabled={busy} autoFocus>
      {busy ? pending : label}
    </button>
  );
}
