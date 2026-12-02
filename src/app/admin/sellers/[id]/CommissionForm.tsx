'use client';

import { useState, useTransition } from 'react';
import { ErrorNote, OkNote } from '@/components/ui';
import { setSellerCommission } from '../../actions';

export function CommissionForm({ sellerId, current }: { sellerId: string; current: number | null }) {
  const [value, setValue] = useState(current === null ? '' : String(current));
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          setOk(null);
          const r = await setSellerCommission(sellerId, value);
          if (r.error) setError(r.error);
          else setOk('Saved. New orders from this shop use it.');
        });
      }}
      className="flex flex-wrap items-end gap-2"
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="commission" className="text-sm font-medium">
          Commission for this shop (%)
        </label>
        <input id="commission" className="input h-11 w-40" inputMode="decimal" placeholder="Default" value={value} onChange={(e) => setValue(e.target.value)} />
      </div>
      <button className="btn-primary min-h-[44px]" disabled={pending}>
        Save
      </button>
      {current !== null && (
        <button type="button" className="btn-ghost min-h-[44px]" onClick={() => setValue('')}>
          Use default
        </button>
      )}
      <div className="w-full">
        <ErrorNote msg={error} />
        <OkNote msg={ok} />
      </div>
    </form>
  );
}
