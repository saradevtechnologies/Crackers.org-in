// Picks the 12-digit UPI UTR out of text read from a payment screenshot (OCR). Pure; tested in utr-extract.test.ts.
//
// UPI apps label it differently: "UPI transaction ID" (Google Pay), "UTR" (PhonePe), "UPI Ref No" (Paytm),
// "Transaction ID", "Reference number". Numbers next to one of those labels win; phone numbers are skipped.

const LABEL = /\b(utr|upi\s*(ref|reference|transaction|txn)|transaction\s*(id|no|number)|txn\s*id|ref(erence)?\s*(no|number|id)\b|rrn)/i;

/** OCR often reads 0 as O and 1 as l or I inside numbers. */
function fixDigits(s: string) {
  return s.replace(/(?<=\d)[Oo](?=[\dOo])|(?<=[\dOo])[Oo](?=\d)/g, '0').replace(/(?<=\d)[lI|](?=\d)/g, '1');
}

export function extractUtr(text: string): string | null {
  const lines = fixDigits(text).split(/\r?\n/);
  let best: { utr: string; score: number; at: number } | null = null;
  lines.forEach((line, i) => {
    // 12 digits, possibly written in groups ("4123 4567 8901").
    for (const m of line.matchAll(/(?<![\d+])(\d[\d ]{10,16}\d)(?!\d)/g)) {
      const raw = m[1];
      const digits = raw.replace(/ /g, '');
      if (digits.length !== 12) continue;
      const before = line.slice(0, m.index ?? 0);
      // "+91 98765 43210" squashes to 12 digits; it's a phone number, not a UTR.
      if (/\+\s*$/.test(before) || (digits.startsWith('91') && /\+91|mobile|phone/i.test(line))) continue;
      let score = 1;
      if (LABEL.test(line)) score += 3;
      else if (i > 0 && LABEL.test(lines[i - 1])) score += 2;
      if (raw === digits) score += 0.5; // UTRs are usually printed as one run of digits
      if (!best || score > best.score) best = { utr: digits, score, at: i };
    }
  });
  return best ? (best as { utr: string }).utr : null;
}
