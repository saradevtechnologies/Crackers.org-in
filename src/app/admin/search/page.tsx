import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { adminSearch, cleanQuery, type SearchHit } from '@/lib/admin-search';
import { EmptyState, PageHeader, Pill } from '@/components/admin/kit';
import { Icon } from '@/components/ui';
import { SearchBox } from './SearchBox';

export const metadata = { title: 'Search' };

const GROUPS: { type: SearchHit['type']; title: string; icon: 'file' | 'store' | 'users' | 'truck' }[] = [
  { type: 'order', title: 'Orders', icon: 'file' },
  { type: 'seller', title: 'Sellers', icon: 'store' },
  { type: 'bulk', title: 'Bulk buyers', icon: 'users' },
  { type: 'lr', title: 'LR numbers', icon: 'truck' },
];

export default async function AdminSearch({ searchParams }: { searchParams: { q?: string } }) {
  const { supabase } = await requireAdmin();
  const q = cleanQuery(searchParams.q ?? '');
  const hits = await adminSearch(supabase, q, 20);
  // One exact order or shop → go straight there.
  if (hits.length === 1 && (/^ORD-?\d+$/i.test(q) || /^\d{5}$/.test(q))) redirect(hits[0].href);

  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <PageHeader title="Search" icon="search" sub="Tip: press Ctrl K (or /) on any admin page to search without leaving it." />
      <SearchBox defaultValue={q} />
      {q.length < 2 ? (
        <p className="text-sm text-muted">Type at least 2 characters. Examples: ORD-10023, 98765 43210, 412345678901 (UTR), 11111, BLK-1001, an LR number or a name.</p>
      ) : !hits.length ? (
        <EmptyState icon="search" title={`Nothing found for "${q}"`} body="Check the spelling, or try the phone number or UTR." />
      ) : (
        GROUPS.map((g) => {
          const list = hits.filter((h) => h.type === g.type);
          if (!list.length) return null;
          return (
            <section key={g.type}>
              <h2 className="mb-2 flex items-center gap-2 text-[15px] font-semibold text-navy">
                <Icon name={g.icon} size={17} /> {g.title} <span className="num text-muted">{list.length}</span>
              </h2>
              <div className="flex flex-col divide-y divide-[#F0E9DC] overflow-hidden rounded-2xl border border-line bg-white shadow-soft">
                {list.map((h) => (
                  <Link key={h.href + h.title} href={h.href} className="flex min-h-[60px] items-center justify-between gap-3 px-4 py-2 text-navy hover:bg-[#FBF8F2] hover:text-navy">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{h.title}</span>
                      <span className="block truncate text-xs text-muted">{h.sub}</span>
                    </span>
                    <Pill tone={/confirmed|completed|approved|delivered/.test(h.status) ? 'good' : /pending|submitted|packed|dispatched/.test(h.status) ? 'warn' : /reject|cancel|suspend/.test(h.status) ? 'bad' : 'neutral'}>
                      <span className="capitalize">{h.status}</span>
                    </Pill>
                  </Link>
                ))}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
