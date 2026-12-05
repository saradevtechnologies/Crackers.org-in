import { Clock, Mail, MapPin, Phone } from 'lucide-react';
import { BUSINESS } from '@/lib/business';
import { getContact, intlDigits, mapEmbedSrc, mapLink, prettyPhone } from '@/lib/contact';
import { getT } from '@/lib/i18n';
import { WhatsAppIcon } from '@/components/WhatsAppIcon';
import { ContactForm } from './ContactForm';

export const metadata = { title: 'Contact us' };

/** Contact details come from app_settings (Admin → Settings → Contact details). */
export default async function ContactPage() {
  const t = getT();
  const c = await getContact();
  const wa = `https://wa.me/${intlDigits(c.whatsapp)}`;
  const tel = `tel:+${intlDigits(c.phone)}`;

  const cards = [
    { icon: <Phone className="h-5 w-5" />, tone: 'bg-maroon-light text-maroon', title: t('ct.call'), body: prettyPhone(c.phone), href: tel },
    { icon: <WhatsAppIcon className="h-5 w-5" />, tone: 'bg-[#E7F8EE] text-[#128C4B]', title: t('ct.whatsapp'), body: prettyPhone(c.whatsapp), href: wa, external: true },
    { icon: <Mail className="h-5 w-5" />, tone: 'bg-[#E8EEF8] text-[#1E3A6B]', title: t('ct.email'), body: c.email, href: `mailto:${c.email}` },
    { icon: <Clock className="h-5 w-5" />, tone: 'bg-gold-light text-gold-text', title: t('ct.hours'), body: c.hours },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy via-[#2A2F5A] to-maroon-dark px-6 py-10 text-white shadow-soft sm:px-10">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-gold/20 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-20 left-1/3 h-56 w-56 rounded-full bg-maroon/40 blur-3xl" aria-hidden="true" />
        <p className="relative text-xs font-semibold uppercase tracking-[0.2em] text-[#F3D99A]">{BUSINESS.name}</p>
        <h1 className="relative mt-2 text-3xl font-semibold sm:text-4xl">{t('ct.title')}</h1>
        <p className="relative mt-2 max-w-xl text-[#D5DBEA]">{t('ct.sub')}</p>
        <div className="relative mt-6 flex flex-wrap gap-3">
          <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[#25D366] px-5 font-semibold text-white shadow-lg transition hover:bg-[#1EBE5A] hover:text-white">
            <WhatsAppIcon className="h-5 w-5" />
            {t('ct.chat')}
          </a>
          <a href={tel} className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-white/10 px-5 font-semibold text-white ring-1 ring-white/30 transition hover:bg-white/20 hover:text-white">
            <Phone className="h-5 w-5" />
            {prettyPhone(c.phone)}
          </a>
        </div>
      </section>

      {/* Quick contact cards */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((k) => {
          const inner = (
            <>
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${k.tone}`}>{k.icon}</span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold uppercase tracking-wider text-muted">{k.title}</span>
                <span className="block break-words font-semibold text-navy">{k.body}</span>
              </span>
            </>
          );
          const cls = 'flex items-center gap-3 rounded-2xl border border-line bg-white p-4 shadow-soft';
          return k.href ? (
            <a key={k.title} href={k.href} {...(k.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className={`${cls} transition hover:-translate-y-0.5 hover:border-gold`}>
              {inner}
            </a>
          ) : (
            <div key={k.title} className={cls}>
              {inner}
            </div>
          );
        })}
      </section>

      {/* Form and map */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-6 shadow-soft">
          <div>
            <h2 className="text-xl font-semibold">{t('ct.formTitle')}</h2>
            <p className="mt-1 text-sm text-muted">{t('ct.formSub')}</p>
          </div>
          <ContactForm />
        </div>

        <div className="flex flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-soft">
          <iframe
            title={t('ct.mapTitle')}
            src={mapEmbedSrc(c)}
            className="h-72 w-full border-0 lg:h-full lg:min-h-[320px]"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            allowFullScreen
          />
          <div className="flex items-start gap-3 border-t border-line p-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-maroon-light text-maroon">
              <MapPin className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">{t('ct.visit')}</p>
              <address className="not-italic text-navy">
                <span className="font-semibold">{BUSINESS.name}</span>
                <span className="block">{c.address}</span>
              </address>
              <a href={mapLink(c)} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-sm font-medium">
                {t('ct.openMaps')} →
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
