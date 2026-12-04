import QRCode from 'qrcode';
import { requireAdmin } from '@/lib/auth';
import { siteUrl } from '@/lib/bulk';
import { PageHeader } from '@/components/admin/kit';
import { CopyButton } from '@/components/admin/client';

export const metadata = { title: 'Share seller sign-up' };

/** Link and QR code for the public seller sign-up page, to share on WhatsApp or print for trade fairs. */
export default async function ShareSellerSignup() {
  await requireAdmin();
  const link = `${siteUrl()}/sell`;
  const qrOpts = { margin: 2, color: { dark: '#1E2A44', light: '#FFFFFF' }, errorCorrectionLevel: 'M' as const };
  const [svg, png] = await Promise.all([
    QRCode.toString(link, { ...qrOpts, type: 'svg' }),
    QRCode.toDataURL(link, { ...qrOpts, width: 1024 }),
  ]);
  const wa = `https://wa.me/?text=${encodeURIComponent(`Sell your crackers on crackers.org.in. Create your seller account here: ${link}`)}`;

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <PageHeader
        icon="store"
        title="Share seller sign-up"
        sub="Anyone with this link can create a seller account. New shops wait in Sellers → Waiting for approval and can't list products until you approve them."
      />
      <div className="flex flex-col gap-6 rounded-2xl border border-line bg-white p-5 shadow-soft sm:flex-row sm:items-center">
        <div className="w-56 shrink-0 self-center overflow-hidden rounded-xl border border-line" dangerouslySetInnerHTML={{ __html: svg }} />
        <div className="flex min-w-0 flex-col gap-3">
          <p className="text-sm text-muted">Sign-up link</p>
          <p className="break-all font-mono text-sm font-semibold">{link}</p>
          <div className="flex flex-wrap gap-2">
            <CopyButton value={link} label="Copy link" className="btn-ghost" />
            <a href={png} download="crackers-seller-signup-qr.png" className="btn-ghost">
              Download QR (PNG)
            </a>
            <a href={wa} target="_blank" rel="noopener noreferrer" className="btn-primary">
              Share on WhatsApp
            </a>
          </div>
          {link.startsWith('http://localhost') && (
            <p className="rounded-lg bg-maroon-light px-3 py-2 text-xs text-maroon-dark">
              This link points to localhost. Set NEXT_PUBLIC_SITE_URL to your live address before sharing it.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
