import { redirect } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { LINK_TYPES } from '@/lib/email-links';
import type { EmailOtpType } from '@supabase/supabase-js';
import { openEmailLink } from '../actions';
import { ContinueButton } from './ContinueButton';

export const metadata = { title: 'Continue', robots: { index: false } };

/**
 * Email links land here (via /auth/confirm). Nothing is used up until the person taps Continue,
 * so link scanners in email apps can't make the link "expire" before it's opened.
 */
export default function OpenEmailLink({ searchParams }: { searchParams: { token_hash?: string; type?: string; next?: string } }) {
  const type = searchParams.type as EmailOtpType | undefined;
  if (!searchParams.token_hash || !type || !LINK_TYPES.includes(type)) redirect('/auth/link-expired');
  const t = getT();
  const kind = type === 'recovery' ? 'reset' : type === 'invite' ? 'invite' : 'other';

  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-4 rounded-2xl border border-line bg-white p-8 text-center shadow-soft">
      <span aria-hidden="true" className="grid h-14 w-14 place-items-center rounded-full bg-cream text-3xl">
        {kind === 'reset' ? '🔑' : kind === 'invite' ? '🎉' : '✉️'}
      </span>
      <div>
        <h1 className="text-2xl font-semibold">{t(`open.${kind}.title`)}</h1>
        <p className="mt-1 text-sm text-muted">{t(`open.${kind}.body`)}</p>
      </div>
      <form action={openEmailLink} className="w-full">
        <input type="hidden" name="token_hash" value={searchParams.token_hash} />
        <input type="hidden" name="type" value={type} />
        <input type="hidden" name="next" value={searchParams.next ?? ''} />
        <ContinueButton label={t('open.continue')} pending={t('login.verifying')} />
      </form>
    </div>
  );
}
