import Link from 'next/link';
import { Icon } from '@/components/ui';

/*
 * Shared search, filter and paging for admin and seller lists. Everything lives in the URL (?q=&page=&…),
 * so the back button, refresh and shared links keep the same view. Server components only.
 */

export const PER_PAGE = 25;

type Params = Record<string, string | null | undefined>;

/** Text search: trimmed, max 80 chars, without characters that break PostgREST filters. */
export function cleanSearch(v: string | string[] | undefined) {
  return String(Array.isArray(v) ? v[0] : v ?? '')
    .replace(/[%,()*\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

export function pageOf(v: string | string[] | undefined) {
  return Math.max(1, Math.min(10_000, Number(Array.isArray(v) ? v[0] : v) || 1));
}

/** [from, to] for supabase .range() */
export function rangeOf(page: number, per = PER_PAGE): [number, number] {
  return [(page - 1) * per, page * per - 1];
}

/** URL for the same list with some params changed. Changing anything but the page goes back to page 1. */
export function listHref(base: string, current: Params, patch: Params) {
  const merged: Params = { ...current, ...(('page' in patch) ? {} : { page: null }), ...patch };
  const p = new URLSearchParams();
  Object.entries(merged).forEach(([k, v]) => {
    if (v && !(k === 'page' && v === '1')) p.set(k, v);
  });
  const qs = p.toString();
  return qs ? `${base}?${qs}` : base;
}

/** Search box (GET form). Keeps the other filters as hidden fields. */
export function SearchBox({ q, placeholder, keep = {}, label = 'Search' }: { q: string; placeholder: string; keep?: Params; label?: string }) {
  return (
    <form className="flex flex-wrap gap-2" role="search">
      <label className="flex min-h-[44px] min-w-[200px] flex-1 items-center gap-2 rounded-xl border border-line bg-white px-3 shadow-soft focus-within:border-gold focus-within:shadow-glow">
        <Icon name="search" size={16} className="text-muted" />
        <span className="sr-only">{label}</span>
        <input name="q" defaultValue={q} placeholder={placeholder} className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none" />
      </label>
      {Object.entries(keep).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <button className="btn-primary min-h-[44px]">{label}</button>
    </form>
  );
}

/** A row of filter chips. */
export function FilterChips({ label, items }: { label?: string; items: { href: string; label: string; active: boolean; count?: number }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-sm">
      {label && <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-muted">{label}</span>}
      {items.map((i) => (
        <Link
          key={i.href + i.label}
          href={i.href}
          aria-current={i.active ? 'true' : undefined}
          className={`whitespace-nowrap rounded-full border px-3 py-1 ${i.active ? 'border-navy bg-navy text-white hover:text-white' : 'border-line bg-white text-navy hover:border-gold hover:text-navy'}`}
        >
          {i.label}
          {i.count !== undefined && <span className={`num ml-1.5 text-xs ${i.active ? 'text-white/80' : 'text-muted'}`}>{i.count}</span>}
        </Link>
      ))}
    </div>
  );
}

/** "Showing 26–50 of 120" with Previous / Next. Renders nothing when everything fits on one page. */
export function Pager({ page, total, per = PER_PAGE, href }: { page: number; total: number; per?: number; href: (page: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / per));
  if (total <= per && page === 1) return total ? <p className="mt-4 text-center text-xs text-muted">{total === 1 ? '1 result' : `${total} results`}</p> : null;
  const from = Math.min(total, (page - 1) * per + 1);
  const to = Math.min(total, page * per);
  return (
    <nav className="mt-4 flex flex-wrap items-center justify-center gap-2 text-sm" aria-label="Pages">
      {page > 1 ? (
        <Link href={href(page - 1)} className="btn-ghost min-h-[40px]" rel="prev">
          ‹ Previous
        </Link>
      ) : (
        <span className="btn-ghost min-h-[40px] cursor-not-allowed opacity-40">‹ Previous</span>
      )}
      <span className="num px-2 text-muted">
        {from}–{to} of {total} · page {page} of {pages}
      </span>
      {page < pages ? (
        <Link href={href(page + 1)} className="btn-ghost min-h-[40px]" rel="next">
          Next ›
        </Link>
      ) : (
        <span className="btn-ghost min-h-[40px] cursor-not-allowed opacity-40">Next ›</span>
      )}
    </nav>
  );
}

/** Message for an empty filtered list, with a link that clears everything. */
export function NoMatches({ clearHref, filtered, empty }: { clearHref: string; filtered: boolean; empty: string }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-[#E0D5C2] bg-white/70 px-6 py-12 text-center">
      <p className="font-medium text-navy">{filtered ? 'Nothing matches these filters.' : empty}</p>
      {filtered && (
        <Link href={clearHref} className="btn-ghost">
          Clear search and filters
        </Link>
      )}
    </div>
  );
}
