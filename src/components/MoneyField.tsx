'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { caretAfter, formatMoneyInput } from '@/lib/money-input';

/**
 * Money input that shows Indian commas while typing (5,00,000) and sends the plain number
 * (500000) under `name`, so server actions read it exactly as before.
 * Clicking into the box selects the whole amount, so a new value can be typed straight away.
 */
export function MoneyField({
  label,
  name,
  defaultValue,
  decimals = 2,
  required,
  hint,
  placeholder,
  className = 'input',
  onValueChange,
}: {
  label: string;
  name: string;
  defaultValue?: number | string | null;
  /** Digits allowed after the point; 0 for whole rupees. */
  decimals?: number;
  required?: boolean;
  hint?: string;
  placeholder?: string;
  className?: string;
  onValueChange?: (raw: string) => void;
}) {
  const first = formatMoneyInput(defaultValue == null ? '' : String(defaultValue), decimals);
  const [raw, setRaw] = useState(first.raw);
  const [display, setDisplay] = useState(first.display);
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (caret.current != null && ref.current && document.activeElement === ref.current) {
      ref.current.setSelectionRange(caret.current, caret.current);
      caret.current = null;
    }
  }, [display]);

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">
          ₹
        </span>
        <input
          ref={ref}
          id={name}
          className={`${className} num pl-7`}
          inputMode={decimals > 0 ? 'decimal' : 'numeric'}
          autoComplete="off"
          value={display}
          required={required}
          placeholder={placeholder}
          onFocus={(e) => {
            const el = e.currentTarget;
            // Select after the browser places the caret, so a click also selects everything.
            window.requestAnimationFrame(() => el.select());
          }}
          onChange={(e) => {
            const typed = e.target.value;
            const next = formatMoneyInput(typed, decimals);
            caret.current = caretAfter(typed, e.target.selectionStart ?? typed.length, next.display);
            setDisplay(next.display);
            setRaw(next.raw);
            onValueChange?.(next.raw);
          }}
        />
      </div>
      <input type="hidden" name={name} value={raw} />
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}
