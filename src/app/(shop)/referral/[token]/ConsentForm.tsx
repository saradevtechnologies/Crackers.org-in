'use client';

import { useState, useTransition } from 'react';
import { ErrorNote } from '@/components/ui';
import { answerReferral } from './actions';

export function ConsentForm({ token }: { token: string }) {
  const [done, setDone] = useState<null | boolean>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (done !== null)
    return (
      <p role="status" className="rounded-2xl bg-leaf-light p-5 text-leaf-dark">
        {done ? 'Thank you. Our team will check your details. When your shop is approved, we email you a link to create your password.' : 'Done. Your shop will not be added.'}
      </p>
    );
  const answer = (agree: boolean) =>
    start(async () => {
      setError(null);
      const r = await answerReferral(token, agree);
      if (r.error) return setError(r.error);
      setDone(agree);
    });
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">Choose Yes only if these details are right and the mobile number is yours. You can log in with it after approval.</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary min-h-[48px]" disabled={pending} onClick={() => answer(true)}>
          Yes, send for approval
        </button>
        <button className="btn-ghost min-h-[48px]" disabled={pending} onClick={() => answer(false)}>
          No, don&apos;t add my shop
        </button>
      </div>
      <ErrorNote msg={error} />
    </div>
  );
}
