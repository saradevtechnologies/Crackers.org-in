// Pure rules for the optional mobile check during password resets (unit-tested in phone-gate.test.ts).
type Who = { role?: string | null; account_type?: string | null; phone?: string | null };

/** Optional extra check on resets: set RESET_PHONE_CHECK=true once mobile codes can be sent (OTP_SENDER). */
export function phoneCheckOn() {
  return process.env.RESET_PHONE_CHECK === 'true';
}

/**
 * Who confirms a code on their registered mobile on a reset, when the check is on:
 * sellers and admins (their logins control money), bulk buyers, and everyone if REQUIRE_PHONE_FOR_ALL_RESETS=true.
 */
export function needsPhoneCheck(profile: Who) {
  return (
    profile.role === 'seller' ||
    profile.role === 'admin' ||
    profile.account_type === 'bulk' ||
    process.env.REQUIRE_PHONE_FOR_ALL_RESETS === 'true'
  );
}

/** With the check on, sellers and admins with no mobile on file can't reset by email alone. */
export function resetBlocked(profile: Who) {
  return (profile.role === 'seller' || profile.role === 'admin') && !profile.phone;
}

/**
 * What must happen before someone who verified an email link or code may set a password:
 *   'code'    confirm the code sent to their registered mobile first
 *   'blocked' a seller/admin reset with no mobile on file (an admin must add one)
 *   'none'    go straight to the password form
 * Invites (first-time set-up) always go straight to the form. Resets and password changes need only
 * the email code, unless RESET_PHONE_CHECK=true adds the mobile check.
 */
export function phoneGate(link: { invite: boolean; recovery: boolean }, profile: Who) {
  if (link.invite || !link.recovery) return 'none' as const;
  if (!phoneCheckOn()) return 'none' as const;
  if (resetBlocked(profile)) return 'blocked' as const;
  return needsPhoneCheck(profile) && profile.phone ? ('code' as const) : ('none' as const);
}
