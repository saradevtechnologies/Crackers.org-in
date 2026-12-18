/*
 * TEMPORARY DEMO ACCESS: remove when SMS OTP goes live (also delete lib/demo-access.ts,
 * app/(shop)/login/demo-actions.ts and the two marked blocks in app/(shop)/login/page.tsx).
 *
 * The one test customer's mobile number. Only this number can use the fixed demo OTP, and only when
 * the server has DEMO_OTP_ENABLED=true. The number itself isn't secret; the code stays on the server.
 */
export const DEMO_PHONE = '+919000000001';
