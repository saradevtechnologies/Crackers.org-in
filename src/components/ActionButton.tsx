'use client';

import { useTransition } from 'react';
import { useConfirm, useToast } from './Feedback';

type Result = { error?: string; ok?: boolean } | undefined;

/**
 * Button that runs a server action with a proper confirm dialog (never the browser's grey box),
 * an optional reason step with preset chips, a pending spinner and a toast with the result.
 */
export function ActionButton({
  action,
  label,
  className = 'btn-primary',
  confirm,
  confirmBody,
  confirmLabel,
  askReason,
  reasons,
  done,
  danger,
  onDone,
}: {
  action: (reason: string) => Promise<Result>;
  label: React.ReactNode;
  className?: string;
  /** Dialog title asking to confirm. */
  confirm?: string;
  confirmBody?: React.ReactNode;
  confirmLabel?: string;
  /** Ask for a reason (dialog label), optionally with preset chips. */
  askReason?: string;
  reasons?: string[];
  /** Toast shown after success. */
  done?: string;
  danger?: boolean;
  /** Runs after success (e.g. leave a page whose record was deleted). */
  onDone?: () => void;
}) {
  const [pending, start] = useTransition();
  const ask = useConfirm();
  const toast = useToast();

  const go = (r: string) =>
    start(async () => {
      const res = await action(r);
      if (res?.error) return toast({ text: res.error, tone: 'error' });
      if (done) toast(done);
      onDone?.();
    });

  return (
    <button
      type="button"
      className={className}
      disabled={pending}
      onClick={async () => {
        if (askReason) {
          const r = await ask({
            title: confirm ?? (typeof label === 'string' ? label : 'Are you sure?'),
            body: confirmBody,
            confirmLabel: confirmLabel ?? (typeof label === 'string' ? label : 'Confirm'),
            tone: danger ? 'danger' : 'primary',
            reason: { label: askReason, presets: reasons },
          });
          if (typeof r === 'string' && r) go(r);
          return;
        }
        if (confirm) {
          const ok = await ask({ title: confirm, body: confirmBody, confirmLabel: confirmLabel ?? (typeof label === 'string' ? label : 'Confirm'), tone: danger ? 'danger' : 'primary' });
          if (!ok) return;
        }
        go('');
      }}
    >
      {pending && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />}
      {label}
    </button>
  );
}
