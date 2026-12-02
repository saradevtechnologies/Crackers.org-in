import Link from 'next/link';
import { Suspense } from 'react';
import { LogoMark } from './Logo';
import { Icon, type IconName } from './ui';
import { PanelNavLink, TabLink } from './PanelNavLink';
import { CountsProvider, TotalBadge } from './PanelCounts';
import { CommandPalette, PaletteTrigger } from './CommandPalette';
import { Toast } from './Toast';

export interface NavItem {
  href: string;
  label: string;
  icon?: IconName;
  /** Static count (seller panel). */
  count?: number;
  /** Key into the streamed counts (admin panel). */
  countKey?: string;
  /** Section heading this item sits under. */
  group?: string;
  /** Show in the phone bottom bar with this short label. */
  tab?: string;
}

/**
 * Layout for the seller and admin panels.
 * Desktop: dark side menu + slim top bar with quick search. Phones: folding menu + bottom tab bar.
 * `countsSlot` streams in the menu badges after the page has rendered.
 */
export function PanelShell({
  title,
  sub,
  nav,
  children,
  countsSlot,
  search,
}: {
  title: string;
  sub?: string;
  nav: NavItem[];
  children: React.ReactNode;
  countsSlot?: React.ReactNode;
  /** Enables Ctrl+K quick search (admin). */
  search?: boolean;
}) {
  const groups: { name: string | undefined; items: NavItem[] }[] = [];
  nav.forEach((n) => {
    const g = groups.find((x) => x.name === n.group);
    if (g) g.items.push(n);
    else groups.push({ name: n.group, items: [n] });
  });
  const tabs = nav.filter((n) => n.tab).slice(0, 5);

  const menu = (
    <nav className="flex flex-col gap-4">
      {groups.map((g) => (
        <div key={g.name ?? 'main'} className="flex flex-col gap-0.5">
          {g.name && <p className="px-3 pb-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#7D8AA6]">{g.name}</p>}
          {g.items.map((n) => (
            <PanelNavLink key={n.href} href={n.href} icon={n.icon} countKey={n.countKey} count={n.count}>
              {n.label}
            </PanelNavLink>
          ))}
        </div>
      ))}
    </nav>
  );

  return (
    <CountsProvider>
      <Suspense fallback={null}>
        <Toast />
      </Suspense>
      <div className="panel-ui flex min-h-screen flex-col md:flex-row">
        {/* Desktop side menu */}
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col gap-5 overflow-y-auto bg-gradient-to-b from-[#1B2640] to-[#141C30] p-4 md:flex">
          <Brand title={title} sub={sub} />
          {menu}
          <div className="mt-auto flex flex-col gap-1 border-t border-white/10 pt-3">
            <Link href="/" className="flex min-h-[40px] items-center gap-3 rounded-xl px-3 text-[13px] text-[#B9C3D6] hover:bg-white/5 hover:text-white">
              <Icon name="home" size={17} /> View the shop
            </Link>
            <SignOut />
          </div>
        </aside>

        {/* Phone top bar with a folding menu */}
        <header className="sticky top-0 z-30 bg-[#1B2640] text-sm md:hidden">
          <details className="group">
            <summary className="flex min-h-[58px] cursor-pointer list-none items-center justify-between gap-3 px-4 [&::-webkit-details-marker]:hidden">
              <Brand title={title} sub={sub} />
              <span className="flex min-h-[44px] items-center gap-2 rounded-xl bg-white/10 px-3 font-semibold text-white">
                Menu <TotalBadge />
                <span aria-hidden="true" className="transition-transform group-open:rotate-180">
                  ▾
                </span>
              </span>
            </summary>
            <div className="max-h-[75vh] overflow-y-auto border-t border-white/10 px-3 pb-4 pt-3">
              {search && <PaletteTrigger dark />}
              <div className="mt-3">{menu}</div>
              <div className="mt-3 border-t border-white/10 pt-2">
                <SignOut />
              </div>
            </div>
          </details>
        </header>

        <div className="flex min-w-0 flex-1 flex-col">
          {search && (
            <div className="sticky top-0 z-20 hidden items-center justify-between gap-4 border-b border-line bg-[#F6F4EF]/85 px-8 py-3 backdrop-blur md:flex">
              <PaletteTrigger />
              <span className="text-xs text-muted">
                Press <span className="kbd">Ctrl</span> <span className="kbd">K</span> anywhere to search
              </span>
            </div>
          )}
          <main className="mx-auto w-full max-w-[1400px] flex-1 p-4 pb-28 md:p-8">{children}</main>
        </div>

        {/* Phone bottom bar */}
        {tabs.length > 0 && (
          <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Quick links">
            {tabs.map((n) => (
              <TabLink key={n.href} href={n.href} icon={n.icon ?? 'home'} label={n.tab!} countKey={n.countKey} count={n.count} />
            ))}
          </nav>
        )}
      </div>
      {countsSlot && <Suspense fallback={null}>{countsSlot}</Suspense>}
      {search && <CommandPalette nav={nav.map((n) => ({ href: n.href, label: n.label }))} />}
    </CountsProvider>
  );
}

function Brand({ title, sub }: { title: string; sub?: string }) {
  return (
    <Link href={title === 'Admin' ? '/admin' : '/seller'} className="flex items-center gap-2.5 text-white hover:text-white">
      <LogoMark size={36} />
      <span className="leading-tight">
        <span className="block text-[15px] font-semibold">{title}</span>
        {sub && <span className="block text-xs text-[#9AA7C2]">{sub}</span>}
      </span>
    </Link>
  );
}

function SignOut() {
  return (
    <>
      <Link
        href="/auth/change-password"
        className="flex min-h-[40px] items-center gap-3 rounded-xl px-3 text-[13px] text-[#B9C3D6] hover:bg-white/5 hover:text-white"
      >
        <Icon name="shield" size={17} /> Change password
      </Link>
      <SignOutButton />
    </>
  );
}

function SignOutButton() {
  return (
    <form action="/auth/signout" method="post">
      <button className="flex min-h-[40px] w-full items-center gap-3 rounded-xl px-3 text-left text-[13px] text-[#B9C3D6] hover:bg-white/5 hover:text-white">
        <Icon name="back" size={17} /> Sign out
      </button>
    </form>
  );
}
