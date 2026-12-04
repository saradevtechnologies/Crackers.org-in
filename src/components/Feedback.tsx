'use client';

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';

/* =====================================================================
 * Dialog: centred on desktop, bottom sheet on phones. Esc / backdrop closes.
 * ===================================================================== */
export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // Latest onClose without re-running the effect below on every render (that stole focus while typing).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      }
      if (e.key === 'Tab' && panel.current) {
        const f = panel.current.querySelectorAll<HTMLElement>('button, [href], input, textarea, select, [tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey, true);
    document.body.style.overflow = 'hidden';
    window.setTimeout(() => {
      // Focus the first field (or the marked button), never the header's close button.
      const target =
        panel.current?.querySelector<HTMLElement>('[data-autofocus]') ??
        panel.current?.querySelector<HTMLElement>('input:not([type="hidden"]), textarea, select') ??
        panel.current?.querySelector<HTMLElement>('button');
      target?.focus();
    }, 30);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = '';
      prev?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-6">
      <div className="absolute inset-0 animate-fade-in bg-navy/40 backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`relative flex max-h-[92vh] w-full animate-sheet flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:animate-pop sm:rounded-2xl ${
          wide ? 'sm:max-w-2xl' : 'sm:max-w-md'
        }`}
      >
        <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-line sm:hidden" aria-hidden="true" />
        <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-4">
          <h2 id={titleId} className="font-sans text-lg font-semibold leading-snug text-navy">
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 flex h-10 w-10 items-center justify-center rounded-full text-muted hover:bg-cream hover:text-navy">
            ✕
          </button>
        </div>
        {children && <div className="overflow-y-auto px-5 pb-4 text-sm text-[#4A4238]">{children}</div>}
        {footer && <div className="flex flex-col-reverse gap-2 border-t border-line bg-[#FBF8F2] px-5 py-3 sm:flex-row sm:justify-end">{footer}</div>}
      </div>
    </div>
  );
}

/* =====================================================================
 * useConfirm(): await confirm({ title, body, confirmLabel, tone, reason })
 *   → false if cancelled; true (or the typed/picked reason) if confirmed.
 * ===================================================================== */
type ConfirmOpts = {
  title: string;
  body?: React.ReactNode;
  confirmLabel?: string;
  tone?: 'primary' | 'danger' | 'success';
  /** Ask for a reason: preset chips plus "Other". */
  reason?: { label: string; presets?: string[]; placeholder?: string };
  /** Ask for one typed value. `mustMatch` keeps the confirm button off until it's typed exactly. */
  input?: { label: string; placeholder?: string; multiline?: boolean; optional?: boolean; mustMatch?: string };
};
type Pending = ConfirmOpts & { id: number; resolve: (v: false | true | string) => void };

const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<false | true | string>>(async () => false);
export const useConfirm = () => useContext(ConfirmCtx);

/* =====================================================================
 * useToast(): toast('Saved') / toast({ text, tone: 'error', action })
 * ===================================================================== */
type ToastInput = string | { text: string; tone?: 'success' | 'error' | 'info'; action?: { label: string; onClick: () => void } };
type ToastItem = { id: number; text: string; tone: 'success' | 'error' | 'info'; action?: { label: string; onClick: () => void } };
const ToastCtx = createContext<(t: ToastInput) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [picked, setPicked] = useState('');
  const [other, setOther] = useState('');
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const confirm = useCallback(
    (o: ConfirmOpts) =>
      new Promise<false | true | string>((resolve) => {
        setPicked(o.reason?.presets?.[0] ?? (o.reason ? 'other' : ''));
        setOther('');
        setPending({ ...o, id: ++seq.current, resolve });
      }),
    [],
  );

  const close = useCallback(
    (v: false | true | string) => {
      pending?.resolve(v);
      setPending(null);
    },
    [pending],
  );

  const toast = useCallback((t: ToastInput) => {
    const item: ToastItem = typeof t === 'string' ? { id: ++seq.current, text: t, tone: 'success' } : { id: ++seq.current, tone: 'success', ...t };
    setToasts((x) => [...x.slice(-2), item]);
    window.setTimeout(() => setToasts((x) => x.filter((y) => y.id !== item.id)), item.action ? 6000 : 3500);
  }, []);

  const input = pending?.input;
  const inputOk = !input || (input.mustMatch ? other.trim().toUpperCase() === input.mustMatch.toUpperCase() : input.optional || !!other.trim());
  const submitInput = () => {
    if (input && inputOk) close(other.trim());
  };
  const reasonValue = pending?.reason ? (picked === 'other' ? other.trim() : picked) : '';
  const toneCls = pending?.tone === 'danger' ? 'btn-primary' : pending?.tone === 'success' ? 'btn-green' : 'btn-primary';

  return (
    <ConfirmCtx.Provider value={confirm}>
      <ToastCtx.Provider value={toast}>
        {children}
        <Dialog
          key={pending?.id ?? 0}
          open={!!pending}
          onClose={() => close(false)}
          title={pending?.title}
          footer={
            <>
              <button type="button" className="btn-ghost min-h-[48px]" onClick={() => close(false)}>
                Cancel
              </button>
              <button
                type="button"
                data-autofocus={pending?.reason || input ? undefined : true}
                className={`${toneCls} min-h-[48px] sm:min-w-[140px]`}
                disabled={(!!pending?.reason && !reasonValue) || !inputOk}
                onClick={() => (input ? submitInput() : close(pending?.reason ? reasonValue : true))}
              >
                {pending?.confirmLabel ?? 'Confirm'}
              </button>
            </>
          }
        >
          {pending?.body && <div className="flex flex-col gap-2">{pending.body}</div>}
          {input && (
            <label className="mt-3 flex flex-col gap-2 text-sm font-medium text-navy">
              {input.label}
              {input.multiline ? (
                <textarea className="input min-h-[72px] py-2 font-normal" maxLength={500} placeholder={input.placeholder} value={other} onChange={(e) => setOther(e.target.value)} />
              ) : (
                <input
                  className="input h-12 font-normal"
                  autoComplete="off"
                  placeholder={input.placeholder}
                  value={other}
                  onChange={(e) => setOther(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      submitInput();
                    }
                  }}
                />
              )}
            </label>
          )}
          {pending?.reason && (
            <fieldset className="mt-3 flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium text-navy">{pending.reason.label}</legend>
              <div className="flex flex-wrap gap-2">
                {[...(pending.reason.presets ?? []), 'other'].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setPicked(r)}
                    aria-pressed={picked === r}
                    className={`min-h-[40px] rounded-full border px-3 text-sm transition ${
                      picked === r ? 'border-maroon bg-maroon-light text-maroon-dark' : 'border-line bg-white text-navy hover:border-[#D9CBB0]'
                    }`}
                  >
                    {r === 'other' ? (pending.reason?.presets?.length ? 'Other…' : 'Type a reason') : r}
                  </button>
                ))}
              </div>
              {picked === 'other' && (
                <textarea
                  className="input min-h-[72px] py-2"
                  placeholder={pending.reason.placeholder ?? 'Type the reason'}
                  value={other}
                  onChange={(e) => setOther(e.target.value)}
                  autoFocus
                />
              )}
            </fieldset>
          )}
        </Dialog>
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[90] flex flex-col items-center gap-2 px-4 md:bottom-6" aria-live="polite">
          {toasts.map((t) => (
            <div
              key={t.id}
              role="status"
              className={`pointer-events-auto flex max-w-md animate-pop items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium text-white shadow-lift ${
                t.tone === 'error' ? 'bg-maroon-dark' : t.tone === 'info' ? 'bg-navy' : 'bg-[#1F4D33]'
              }`}
            >
              <span aria-hidden="true">{t.tone === 'error' ? '⚠' : t.tone === 'info' ? 'ℹ' : '✓'}</span>
              <span className="flex-1">{t.text}</span>
              {t.action && (
                <button
                  type="button"
                  className="rounded-lg bg-white/15 px-2.5 py-1 text-xs font-semibold hover:bg-white/25"
                  onClick={() => {
                    t.action!.onClick();
                    setToasts((x) => x.filter((y) => y.id !== t.id));
                  }}
                >
                  {t.action.label}
                </button>
              )}
            </div>
          ))}
        </div>
      </ToastCtx.Provider>
    </ConfirmCtx.Provider>
  );
}
