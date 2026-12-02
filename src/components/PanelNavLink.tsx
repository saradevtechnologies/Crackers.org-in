'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from './ui';
import { CountBadge, useCount } from './PanelCounts';

function isActive(path: string, href: string) {
  return href === path || (href !== '/admin' && href !== '/seller' && path.startsWith(href + '/'));
}

/** Side-menu link: icon, label, live count, gold bar on the current page. */
export function PanelNavLink({
  href,
  icon,
  countKey,
  count,
  children,
}: {
  href: string;
  icon?: IconName;
  countKey?: string;
  count?: number;
  children: React.ReactNode;
}) {
  const active = isActive(usePathname(), href);
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`group relative flex min-h-[42px] items-center gap-3 rounded-xl px-3 text-[13.5px] transition-colors ${
        active ? 'bg-white/[0.09] font-semibold text-white' : 'text-[#B9C3D6] hover:bg-white/[0.05] hover:text-white'
      }`}
    >
      {active && <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-gold" aria-hidden="true" />}
      {icon && <Icon name={icon} size={18} className={active ? 'text-gold' : 'text-[#8D9AB5] group-hover:text-[#C9D2E3]'} />}
      <span className="flex-1 truncate">{children}</span>
      <CountBadge countKey={countKey} fallback={count} />
    </Link>
  );
}

/** Phone bottom bar item. */
export function TabLink({ href, icon, label, countKey, count }: { href: string; icon: IconName; label: string; countKey?: string; count?: number }) {
  const active = isActive(usePathname(), href);
  const n = useCount(countKey, count);
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`relative flex min-h-[60px] flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold ${active ? 'text-maroon' : 'text-[#5E5447]'}`}
    >
      <Icon name={icon} size={21} />
      {label}
      {!!n && <span className="num absolute right-[20%] top-1.5 min-w-[18px] rounded-full bg-maroon px-1 text-center text-[10px] text-white">{n}</span>}
      {active && <span className="absolute inset-x-6 top-0 h-[3px] rounded-b-full bg-maroon" aria-hidden="true" />}
    </Link>
  );
}
