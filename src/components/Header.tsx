import Link from 'next/link';
import { getSession } from '@/lib/auth';
import { EstimateCount } from './EstimateCount';
import { LogoMark, Wordmark } from './Logo';
import { HeaderShell, MobileTabs, NavLink } from './NavClient';
import { Icon } from './ui';
import { LangToggle } from './Lang';
import { BUSINESS, showPhone, telHref } from '@/lib/business';
import { getT } from '@/lib/i18n';

export { MobileTabs };

const OFFERS = [
  'Diwali early booking is open',
  'Up to 80% off MRP',
  'Licensed Sivakasi manufacturers only',
  'Lorry parcel delivery across India',
  'Green crackers clearly marked',
];

function OfferStrip() {
  const items = [...OFFERS, ...OFFERS];
  return (
    <div className="relative overflow-hidden bg-gradient-to-r from-maroon-dark via-maroon to-maroon-dark text-[12px] font-medium text-[#F3D99A]">
      <div className="flex w-max animate-marquee gap-10 whitespace-nowrap py-1.5 hover:[animation-play-state:paused]">
        {items.map((t, i) => (
          <span key={i} className="flex items-center gap-10">
            {t}
            <span aria-hidden="true" className="text-gold">✦</span>
          </span>
        ))}
      </div>
      <div className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-maroon-dark to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-maroon-dark to-transparent" />
    </div>
  );
}

export async function Header() {
  const { profile } = await getSession();
  const t = getT();
  return (
    <>
      <OfferStrip />
      <HeaderShell>
        {/*
          Fixed layout per screen size, so nothing jumps to another line when more links appear after login:
            phones      logo · actions / search          (page links are in the bottom tabs)
            md – xl     logo · actions / search · links
            xl and up   logo · search · links · actions   (one row)
        */}
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3">
          <Link href="/" className="group order-1 flex shrink-0 items-center gap-2.5" aria-label="crackers.org.in home">
            <LogoMark className="transition-transform duration-500 group-hover:rotate-[20deg] group-hover:scale-105" />
            <Wordmark />
          </Link>

          {/* Actions: always on the first row */}
          <div className="order-2 ml-auto flex shrink-0 items-center gap-4 whitespace-nowrap text-sm xl:order-4 xl:ml-0">
            {profile?.role === 'admin' && <NavLink href="/admin">{t('nav.admin')}</NavLink>}
            {profile?.role === 'seller' && <NavLink href="/seller">{t('nav.seller')}</NavLink>}
            {!profile && <NavLink href="/login">{t('nav.signIn')}</NavLink>}
            {/* Phones: the bottom tabs are full, so Contact is an icon here. */}
            <Link href="/contact" aria-label={t('nav.contact')} title={t('nav.contact')} className="flex h-10 w-10 items-center justify-center rounded-full text-navy hover:bg-cream md:hidden">
              <Icon name="phone" size={19} />
            </Link>
            <LangToggle />
            <Link href="/estimate" aria-label={t('nav.estimate')} className="btn-primary min-h-[40px] rounded-full px-3 sm:px-4">
              <Icon name="file" size={17} />
              <span className="hidden sm:inline">{t('nav.estimate')}</span>
              <EstimateCount />
            </Link>
          </div>

          {/* Forces the second row between md and xl */}
          <div className="order-3 hidden h-0 basis-full md:block xl:hidden" aria-hidden="true" />

          <form
            action="/products"
            className="group order-4 flex h-11 min-w-0 basis-full items-center gap-2 rounded-full border border-line bg-white/80 pl-4 pr-1 text-muted shadow-soft transition-all duration-200 focus-within:border-gold focus-within:bg-white focus-within:shadow-glow md:min-w-[200px] md:flex-1 md:basis-0 xl:order-2"
          >
            <Icon name="search" className="transition-colors group-focus-within:text-maroon" />
            <label htmlFor="hq" className="sr-only">
              {t('nav.searchBtn')}
            </label>
            <input
              id="hq"
              name="q"
              placeholder={t('nav.search')}
              className="h-full min-w-0 flex-1 bg-transparent text-sm text-navy outline-none placeholder:text-[#A39787]"
            />
            <button type="submit" className="btn-gold min-h-[36px] rounded-full px-4 text-xs">
              {t('nav.searchBtn')}
            </button>
          </form>

          {/* Page links: md and up (phones use the bottom tabs) */}
          <nav className="order-5 hidden shrink-0 items-center gap-5 whitespace-nowrap text-sm md:flex xl:order-3" aria-label="Main">
            <NavLink href="/products">{t('nav.shop')}</NavLink>
            <NavLink href="/quick-order">{t('nav.quick')}</NavLink>
            <NavLink href="/contact">{t('nav.contact')}</NavLink>
            {profile && (
              <>
                <NavLink href="/orders">{t('nav.orders')}</NavLink>
                <NavLink href="/account">{t('nav.account')}</NavLink>
              </>
            )}
          </nav>
        </div>
        <div className="toran" aria-hidden="true" />
      </HeaderShell>
    </>
  );
}

export function Footer() {
  return (
    <footer className="relative mt-16 bg-navy text-[#C9D2E3]">
      <div className="toran absolute inset-x-0 top-0" aria-hidden="true" />
      <div className="mx-auto flex max-w-6xl flex-wrap gap-x-12 gap-y-6 px-4 pb-10 pt-12 text-sm">
        <div className="max-w-xs flex-1">
          <div className="flex items-center gap-2.5">
            <LogoMark size={34} />
            <Wordmark light />
          </div>
          <p className="mt-3">Marketplace for licensed Sivakasi firecracker sellers.</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-[#F3D99A]">Sell & buy</p>
          <Link href="/sell" className="text-[#C9D2E3] hover:text-white">
            Sell on crackers.org.in
          </Link>
          <Link href="/bulk/apply" className="text-[#C9D2E3] hover:text-white">
            Bulk buyers (shop owners)
          </Link>
          <Link href="/safety" className="text-[#C9D2E3] hover:text-white">
            Safety guide
          </Link>
        </div>
        <div className="flex flex-col gap-1.5">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-[#F3D99A]">Legal</p>
          <Link href="/terms" className="text-[#C9D2E3] hover:text-white">
            Terms
          </Link>
          <Link href="/privacy" className="text-[#C9D2E3] hover:text-white">
            Privacy
          </Link>
        </div>
        <address className="flex max-w-xs flex-col gap-1.5 not-italic">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-[#F3D99A]">Contact us</p>
          <p className="font-medium text-white">{BUSINESS.name}</p>
          {BUSINESS.addressLines.map((l) => (
            <span key={l}>{l}</span>
          ))}
          <span>
            {BUSINESS.phones.map((p, i) => (
              <span key={p}>
                {i > 0 && ' / '}
                <a href={telHref(p)} className="text-[#C9D2E3] hover:text-white">
                  {showPhone(p)}
                </a>
              </span>
            ))}
          </span>
          <a href={`mailto:${BUSINESS.email}`} className="text-[#C9D2E3] hover:text-white">
            {BUSINESS.email}
          </a>
          <Link href="/contact" className="text-[#C9D2E3] hover:text-white">
            Contact page
          </Link>
        </address>
      </div>
      <div className="border-t border-white/10 py-4 text-center text-xs text-[#8D9AB5]">
        Celebrate safely. Burst crackers in open spaces, with a bucket of water nearby.
      </div>
    </footer>
  );
}
