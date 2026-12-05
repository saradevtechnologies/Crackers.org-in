'use client';

import { useEffect, useRef, useState } from 'react';
import { BadgeCheck } from 'lucide-react';

const TIP = 'Licence checked by crackers.org.in';

/** "Licence verified" with a green tick. Tooltip on hover (desktop) and on tap (phones, where hover doesn't exist). */
export function LicenceVerified() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  // A tap anywhere else closes the tooltip.
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  return (
    <span ref={ref} className="group relative inline-flex items-center align-middle">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        onBlur={() => setOpen(false)}
        aria-describedby="licence-tip"
        title={TIP}
        className="inline-flex items-center gap-1 rounded leading-[inherit] text-leaf-dark"
      >
        <BadgeCheck aria-hidden="true" className="h-[1em] w-[1em] shrink-0" strokeWidth={2.25} />
        <span>Licence verified</span>
      </button>
      <span
        id="licence-tip"
        role="tooltip"
        className={`pointer-events-none absolute bottom-full left-0 z-20 mb-1.5 whitespace-nowrap rounded-lg bg-navy px-2.5 py-1.5 text-xs font-medium text-white shadow-lg transition-opacity duration-150 group-hover:opacity-100 ${
          open ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {TIP}
      </span>
    </span>
  );
}
