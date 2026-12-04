import { BUSINESS, businessAddress, showPhone, telHref } from '@/lib/business';

export const metadata = { title: 'Contact us' };

export default function ContactPage() {
  const map = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(businessAddress)}`;
  return (
    <article className="mx-auto flex max-w-2xl flex-col gap-5 rounded-2xl border border-line bg-white p-6">
      <div>
        <h1 className="text-2xl font-semibold">Contact us</h1>
        <p className="mt-1 text-muted">Questions about an order, a seller or bulk buying? Call, WhatsApp or email us.</p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <section>
          <h2 className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">Address</h2>
          <address className="not-italic leading-relaxed">
            <span className="font-semibold">{BUSINESS.name}</span>
            {BUSINESS.addressLines.map((l) => (
              <span key={l} className="block">
                {l}
              </span>
            ))}
          </address>
          <a href={map} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm">
            Open in Google Maps
          </a>
        </section>
        <section className="flex flex-col gap-1">
          <h2 className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">Phone</h2>
          {BUSINESS.phones.map((p) => (
            <a key={p} href={telHref(p)} className="text-lg font-medium">
              {showPhone(p)}
            </a>
          ))}
          <h2 className="mb-1 mt-3 text-xs font-semibold uppercase tracking-wider text-muted">Email</h2>
          <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a>
        </section>
      </div>
    </article>
  );
}
