import 'server-only';
import { DEMO_PHONE } from '@/lib/demo-phone';

/*
 * TEMPORARY DEMO ACCESS: remove when SMS OTP goes live (see lib/demo-phone.ts for the full list).
 *
 * While SMS isn't set up, the test customer can log in on the normal mobile login page with a fixed code.
 * Off unless DEMO_OTP_ENABLED=true. Works for DEMO_PHONE only; every other number uses real SMS as before.
 */
export const DEMO_EMAIL = 'demo.customer@example.com';
export const DEMO_OTP = '246810';

export function demoOtpOn() {
  return process.env.DEMO_OTP_ENABLED === 'true';
}

export function isDemoPhone(phone: string) {
  return phone === DEMO_PHONE;
}
