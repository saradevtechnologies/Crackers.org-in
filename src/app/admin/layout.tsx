import { requireAdmin } from '@/lib/auth';
import { getAdminCounts } from '@/lib/admin-data';
import { PanelShell, type NavItem } from '@/components/PanelShell';
import { SetCounts } from '@/components/PanelCounts';
import { Suspense } from 'react';
import Link from 'next/link';
import { whatsappAlert } from '@/lib/whatsapp-health';

export const dynamic = 'force-dynamic';

/** Streams the menu badges in after the page renders, so no admin page waits on them. */
async function AdminCounts() {
  const c = await getAdminCounts();
  return (
    <SetCounts
      counts={{
        payments: c.payments,
        tracking: c.lateDispatch + c.lateDelivery + c.deliveryIssues,
        refunds: c.refunds,
        sellers: c.sellers + c.payoutAccounts + c.referrals,
        bulk: c.bulk,
        outbox: c.outbox,
      }}
    />
  );
}

/** Shown on every admin page while WhatsApp needs attention. */
async function WhatsappBanner() {
  const msg = await whatsappAlert().catch(() => null);
  if (!msg) return null;
  return (
    <Link href="/admin/outbox" role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-maroon/30 bg-maroon-light px-4 py-3 text-sm font-medium text-maroon-dark">
      <span>⚠ {msg}</span>
      <span aria-hidden="true">→</span>
    </Link>
  );
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { isOwner, profile } = await requireAdmin();
  const owner = (items: NavItem[]) => (isOwner ? items : []);
  const nav: NavItem[] = [
    { group: 'Daily work', href: '/admin', label: 'Dashboard', icon: 'home', tab: 'Home' },
    { group: 'Daily work', href: '/admin/payments', label: 'Payments', icon: 'card', countKey: 'payments', tab: 'Payments' },
    { group: 'Daily work', href: '/admin/tracking', label: 'Order tracking', icon: 'truck', countKey: 'tracking', tab: 'Tracking' },
    { group: 'Daily work', href: '/admin/orders', label: 'All orders', icon: 'list' },
    { group: 'Daily work', href: '/admin/refunds', label: 'Refunds owed', icon: 'refund', countKey: 'refunds' },
    { group: 'Shops & buyers', href: '/admin/sellers', label: 'Sellers', icon: 'store', countKey: 'sellers', tab: 'Sellers' },
    { group: 'Shops & buyers', href: '/admin/bulk', label: 'Bulk buyers', icon: 'users', countKey: 'bulk' },
    { group: 'Shops & buyers', href: '/admin/products', label: 'Catalogue review', icon: 'grid' },
    ...owner([
      { group: 'Money', href: '/admin/payouts', label: 'Seller payouts', icon: 'money' },
      { group: 'Money', href: '/admin/exports', label: 'CSV exports', icon: 'download' },
    ]),
    { group: 'Site', href: '/admin/messages', label: 'Contact messages', icon: 'phone' },
    { group: 'Site', href: '/admin/outbox', label: 'WhatsApp outbox', icon: 'message', countKey: 'outbox' },
    { group: 'Site', href: '/admin/hero', label: 'Home page slides', icon: 'slides' },
    { group: 'Site', href: '/admin/areas', label: 'PIN / state blocks', icon: 'map' },
    ...owner([
      { group: 'Site', href: '/admin/settings', label: 'Settings', icon: 'settings' },
      { group: 'Site', href: '/admin/team', label: 'Admins', icon: 'shield' },
      { group: 'Site', href: '/admin/activity', label: 'Activity log', icon: 'activity' },
    ]),
  ];
  // Search lives in "Daily work" (and the phone bottom bar); Ctrl+K works everywhere.
  nav.splice(5, 0, { group: 'Daily work', href: '/admin/search', label: 'Search', icon: 'search', tab: 'Search' });
  return (
    <PanelShell title="Admin" sub={isOwner ? 'Owner' : `Staff · ${profile.full_name ?? ''}`} nav={nav} countsSlot={<AdminCounts />} search>
      <Suspense fallback={null}>
        <WhatsappBanner />
      </Suspense>
      {children}
    </PanelShell>
  );
}
