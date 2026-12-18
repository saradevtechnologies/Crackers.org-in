'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useT } from './Lang';
import { WhatsAppIcon } from './WhatsAppIcon';

const GAP = 16;

/**
 * Floating WhatsApp button, bottom right, on every shop page.
 * Opens wa.me with an enquiry message; on a product page it names the product and links to it.
 * Sits above any fixed bottom bar (the phone tab bar, the Quick order summary) marked with data-bottom-bar.
 */
export function WhatsAppFloat({ number }: { number: string }) {
  const t = useT();
  const path = usePathname();
  const [bottom, setBottom] = useState(GAP);

  useEffect(() => {
    const place = () => {
      let top = window.innerHeight;
      document.querySelectorAll<HTMLElement>('[data-bottom-bar]').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.height > 0 && r.top < top) top = r.top;
      });
      setBottom(window.innerHeight - top + GAP);
    };
    place();
    const ro = new ResizeObserver(place);
    document.querySelectorAll('[data-bottom-bar]').forEach((el) => ro.observe(el));
    window.addEventListener('resize', place);
    // Bars can appear after navigation (e.g. the Quick order summary); check again shortly after.
    const id = window.setTimeout(place, 400);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', place);
      window.clearTimeout(id);
    };
  }, [path]);

  const digits = number.replace(/\D/g, '');
  if (digits.length < 10 || path.startsWith('/checkout')) return null;
  const to = digits.length === 10 ? `91${digits}` : digits;

  const open = () => {
    const lines = [t('wa.text')];
    if (path.startsWith('/products/')) {
      const name = document.querySelector('main h1')?.textContent?.trim();
      if (name) lines.push(t('wa.product', { name }));
      lines.push(window.location.href.split('?')[0]);
    } else if (path !== '/') {
      lines.push(t('wa.page', { page: window.location.href.split('?')[0] }));
    }
    window.open(`https://wa.me/${to}?text=${encodeURIComponent(lines.join('\n'))}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <button
      type="button"
      onClick={open}
      aria-label={t('wa.label')}
      title={t('wa.label')}
      style={{ bottom: `calc(${bottom}px + env(safe-area-inset-bottom, 0px))` }}
      className="group fixed right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-[0_10px_25px_-8px_rgba(18,140,75,.7)] transition-[transform,bottom] duration-200 hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#128C4B] print:hidden md:right-6"
    >
      <span className="absolute inset-0 animate-ping rounded-full bg-[#25D366] opacity-20 motion-reduce:hidden" aria-hidden="true" />
      <WhatsAppIcon className="relative h-7 w-7" />
      <span className="pointer-events-none absolute right-full mr-3 hidden whitespace-nowrap rounded-full bg-navy px-3 py-1.5 text-xs font-semibold text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 md:block">
        {t('wa.label')}
      </span>
    </button>
  );
}
