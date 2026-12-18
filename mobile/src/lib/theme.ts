// Website colours (tailwind.config.ts).
export const C = {
  maroon: '#9B1C1C',
  maroonLight: '#FBE6E6',
  gold: '#D4A23A',
  goldLight: '#FBF1DC',
  navy: '#1E2A44',
  cream: '#FFFBF4',
  line: '#EADFCB',
  muted: '#6B5E4E',
  leaf: '#2E6B47',
  leafLight: '#E7F3EC',
  white: '#FFFFFF',
  text: '#1F1A14',
};

export const SUB_STATUS: Record<string, string> = {
  awaiting_payment: 'Awaiting payment',
  confirmed: 'Confirmed',
  packed: 'Packed',
  dispatched: 'Dispatched',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export const ORDER_STATUS: Record<string, string> = {
  payment_pending: 'Payment pending',
  payment_submitted: 'Verifying payment',
  confirmed: 'Confirmed',
  completed: 'Completed',
  rejected: 'Payment rejected',
  cancelled: 'Cancelled',
};

export const inr = (n: number) => `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
