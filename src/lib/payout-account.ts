/** "Name · A/c 1234567890 · SBIN0001234  |  UPI shop@okbank" (full number: admin screens only). */
export function accountText(name: string | null, number: string | null, ifsc: string | null, upi: string | null) {
  const bank = number ? `${name ?? ''} · A/c ${number} · ${ifsc ?? ''}` : null;
  return [bank, upi ? `UPI ${upi}` : null].filter(Boolean).join('  |  ') || 'None';
}
