// Pure helpers for money inputs typed with Indian commas (12,34,567.50). Unit-tested in money-input.test.ts.

/** Indian digit grouping: last three digits, then pairs. "1234567" → "12,34,567". */
export function groupIndian(intDigits: string) {
  if (intDigits.length <= 3) return intDigits;
  const last3 = intDigits.slice(-3);
  const rest = intDigits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${rest},${last3}`;
}

/**
 * Cleans whatever was typed or pasted into { raw, display }.
 *   raw     plain number for the form ("1234567.5"), '' when empty
 *   display what the box shows ("12,34,567.5")
 * Keeps up to `decimals` digits after the point (0 = whole rupees only).
 */
export function formatMoneyInput(typed: string, decimals = 2) {
  let s = String(typed ?? '').replace(/[^\d.]/g, '');
  const dot = s.indexOf('.');
  let int = dot === -1 ? s : s.slice(0, dot);
  let dec = dot === -1 ? null : s.slice(dot + 1).replace(/\./g, '');
  if (decimals <= 0) dec = null;
  else if (dec !== null) dec = dec.slice(0, decimals);
  int = int.replace(/^0+(?=\d)/, '');
  if (int === '' && dec !== null) int = '0';
  const raw = int === '' ? '' : dec ? `${int}.${dec}` : int;
  const display = int === '' ? '' : `${groupIndian(int)}${dec !== null ? `.${dec}` : ''}`;
  return { raw, display };
}

/** Where the caret should go in `display` so it stays after the same number of digits/points as in the typed text. */
export function caretAfter(typed: string, caret: number, display: string) {
  const keep = typed.slice(0, caret).replace(/[^\d.]/g, '').length;
  if (keep === 0) return 0;
  let seen = 0;
  for (let i = 0; i < display.length; i++) {
    if (/[\d.]/.test(display[i])) seen++;
    if (seen === keep) return i + 1;
  }
  return display.length;
}
