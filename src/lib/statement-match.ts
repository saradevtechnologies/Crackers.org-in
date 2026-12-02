/**
 * Bank statement matching for the payments screen. Runs entirely in the browser: the statement is
 * never uploaded. No imports, so `npm test` can run it directly.
 *
 * A statement is any table (CSV / pasted rows). For each order we look for a row whose text contains
 * the order's UTR / bank reference, then check that the same row has a cell equal to the order amount.
 */
export interface StatementRow {
  text: string; // all cells joined, upper-case, separators removed
  amounts: number[];
}

export type MatchStatus = 'matched' | 'amount_differs' | 'not_found';

export interface MatchResult {
  status: MatchStatus;
  /** Amounts seen on the row with this reference (for "amount differs"). */
  seen?: number[];
}

/** Numbers that look like money: "12,450.00", "₹ 5,80,000", "12450 CR". */
export function parseAmount(cell: string): number | null {
  const c = cell.replace(/[₹,\s]/g, '').replace(/(CR|DR|INR)$/i, '').replace(/^(INR|RS\.?)/i, '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(c)) return null;
  const n = Math.abs(Number(c));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function buildRows(table: string[][]): StatementRow[] {
  return table
    .map((cells) => {
      const amounts = cells.map((c) => parseAmount(String(c ?? ''))).filter((n): n is number => n !== null);
      const text = cells.join(' ').toUpperCase().replace(/[^A-Z0-9]/g, '');
      return { text, amounts };
    })
    .filter((r) => r.text.length > 0);
}

/** Normalised reference: upper-case letters and digits only. */
export function normRef(ref: string | null | undefined) {
  return (ref ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function matchPayment(rows: StatementRow[], ref: string | null | undefined, amount: number): MatchResult {
  const r = normRef(ref);
  if (r.length < 6) return { status: 'not_found' };
  const hits = rows.filter((row) => row.text.includes(r));
  if (!hits.length) return { status: 'not_found' };
  const seen = Array.from(new Set(hits.flatMap((h) => h.amounts)));
  const ok = hits.some((h) => h.amounts.some((a) => Math.abs(a - amount) < 0.5));
  return ok ? { status: 'matched' } : { status: 'amount_differs', seen };
}
