import { inr } from '@/lib/format';

/** Order details as a WhatsApp message (for the wa.me buttons). Never includes the pickup OTP. */
export function orderMessage(
  o: { id: string; order_no: string; total: number | string; ship_city: string; ship_state: string; ship_pincode: string },
  statusLabel: string,
  items: { name: string; qty: number }[],
  site: string,
) {
  const shown = items.slice(0, 20).map((i) => `${i.name} × ${i.qty}`);
  if (items.length > 20) shown.push(`+${items.length - 20} more items`);
  return [
    `*Order ${o.order_no}*`,
    ...shown,
    '',
    `*Total: ${inr(Number(o.total))}*`,
    `Status: ${statusLabel}`,
    `Deliver to: ${o.ship_city}, ${o.ship_state} ${o.ship_pincode}`,
    '',
    `View, pay or track: ${site}/orders/${o.id}`,
    'crackers.org.in',
  ].join('\n');
}
