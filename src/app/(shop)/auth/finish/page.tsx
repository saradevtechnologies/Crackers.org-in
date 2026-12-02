'use client';

import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { destinationFor } from '@/lib/email-links';
import { useT } from '@/components/Lang';

/**
 * For links from Supabase's default email templates, which put the session after "#"
 * (#access_token=…&refresh_token=…&type=recovery) or an error (#error_code=otp_expired).
 * That part never reaches the server, so it's read here and stored as the normal login cookies.
 */
export default function FinishEmailLink() {
  const t = useT();
  const [failed, setFailed] = useState(false);
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const query = new URLSearchParams(window.location.search);
    const access = hash.get('access_token');
    const refresh = hash.get('refresh_token');
    const type = hash.get('type');
    // Drop the tokens from the address bar and history straight away.
    window.history.replaceState(null, '', window.location.pathname);

    const expired = () => window.location.replace(`/auth/link-expired${type ? `?type=${encodeURIComponent(type)}` : ''}`);
    if (!access || !refresh) return expired();

    createClient()
      .auth.setSession({ access_token: access, refresh_token: refresh })
      .then(({ error }) => {
        if (error) return expired();
        // Full page load so the server sees the new login cookies.
        window.location.replace(destinationFor(type, query.get('next')));
      })
      .catch(() => setFailed(true));
  }, []);

  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-3 rounded-2xl border border-line bg-white p-8 text-center shadow-soft">
      {failed ? (
        <>
          <p className="font-semibold">{t('common.tryAgain')}</p>
          <a href="/forgot-password" className="btn-primary min-h-[48px] w-full">
            {t('expired.cta')}
          </a>
        </>
      ) : (
        <>
          <span className="h-8 w-8 animate-spin rounded-full border-4 border-line border-t-maroon" aria-hidden="true" />
          <p className="text-sm text-muted">{t('finish.wait')}</p>
        </>
      )}
    </div>
  );
}
