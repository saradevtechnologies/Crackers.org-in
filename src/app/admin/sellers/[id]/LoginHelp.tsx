'use client';

import { ActionButton } from '@/components/ActionButton';
import { emailSellerLoginCode, whatsappSellerSetupLink } from '../../actions';

/** Buttons for when a seller can't log in. Both replace any older email link or code. */
export function LoginHelp({ sellerId, email, phone }: { sellerId: string; email: string | null; phone: string | null }) {
  if (!email) {
    return <p className="text-sm text-muted">No email on this login. The seller logs in at /login with their mobile number (OTP).</p>;
  }
  return (
    <div className="flex flex-wrap gap-2">
      <ActionButton
        action={() => emailSellerLoginCode(sellerId)}
        label="Email a login code"
        className="btn-ghost min-h-[44px]"
        confirm="Email a new login code?"
        confirmBody={<>We email {email} a code and a button to set a password. Older emails stop working.</>}
        confirmLabel="Send email"
        done="Email sent. Ask the seller to use the newest one."
      />
      {phone && (
        <ActionButton
          action={() => whatsappSellerSetupLink(sellerId)}
          label="Send setup link on WhatsApp"
          className="btn-ghost min-h-[44px]"
          confirm="Send a setup link on WhatsApp?"
          confirmBody={<>A one-time link goes to the shop&apos;s registered number {phone}. It works once, for 1 hour, and cancels older email links.</>}
          confirmLabel="Send link"
          done="Setup link sent on WhatsApp."
        />
      )}
    </div>
  );
}
