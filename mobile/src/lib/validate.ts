// Same rules as the website (src/lib/validate.ts there).
export const MOBILE_RE = /^[6-9]\d{9}$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const OTP_RE = /^\d{6}$/;

/** Digits only, last 10 (drops +91 / 0 prefixes people type). */
export function tenDigits(input: string) {
  const d = (input || '').replace(/\D/g, '');
  return d.length > 10 ? d.slice(-10) : d;
}
