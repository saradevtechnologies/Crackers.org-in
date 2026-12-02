import Link from 'next/link';
import { Icon, type IconName } from '@/components/ui';

/* Shared building blocks for the admin and seller panels. Server-safe (no hooks). */

export type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'info' | 'brand';

const TONES: Record<Tone, { pill: string; dot: string; text: string; soft: string }> = {
  neutral: { pill: 'bg-[#F1EEE8] text-[#4A4238] ring-[#E4DED3]', dot: 'bg-[#A39787]', text: 'text-navy', soft: 'bg-[#F7F5F0]' },
  good: { pill: 'bg-[#E9F5EE] text-[#1D5A37] ring-[#CBE6D6]', dot: 'bg-[#2E8B57]', text: 'text-[#1D5A37]', soft: 'bg-[#F1F9F4]' },
  warn: { pill: 'bg-[#FDF3DC] text-[#7A5410] ring-[#F1DDA8]', dot: 'bg-[#D4A23A]', text: 'text-[#7A5410]', soft: 'bg-[#FFF9EC]' },
  bad: { pill: 'bg-[#FCEBEB] text-[#8A1717] ring-[#F3CCCC]', dot: 'bg-[#C23A2A]', text: 'text-[#8A1717]', soft: 'bg-[#FFF5F5]' },
  info: { pill: 'bg-[#EAF0FA] text-[#1E3A6B] ring-[#D2DDF0]', dot: 'bg-[#3B6BC4]', text: 'text-[#1E3A6B]', soft: 'bg-[#F4F7FD]' },
  brand: { pill: 'bg-maroon-light text-maroon-dark ring-[#F1CFCF]', dot: 'bg-maroon', text: 'text-maroon-dark', soft: 'bg-[#FFF7F7]' },
};

export function Pill({ tone = 'neutral', children, dot = true }: { tone?: Tone; children: React.ReactNode; dot?: boolean }) {
  const t = TONES[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${t.pill}`}>
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${t.dot}`} aria-hidden="true" />}
      {children}
    </span>
  );
}

/** Page title with an optional one-line summary strip ("12 to verify · ₹4,82,300 · oldest 6 h"). */
export function PageHeader({
  title,
  sub,
  icon,
  actions,
  summary,
}: {
  title: string;
  sub?: React.ReactNode;
  icon?: IconName;
  actions?: React.ReactNode;
  summary?: { label: string; value: React.ReactNode; tone?: Tone }[];
}) {
  return (
    <header className="mb-5 flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          {icon && (
            <span className="mt-0.5 hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-maroon shadow-soft ring-1 ring-line sm:flex">
              <Icon name={icon} size={20} />
            </span>
          )}
          <div className="min-w-0">
            <h1 className="text-[22px] font-semibold leading-tight tracking-tight text-navy sm:text-[26px]">{title}</h1>
            {sub && <p className="mt-0.5 max-w-2xl text-sm text-muted">{sub}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {summary && summary.length > 0 && (
        <dl className="flex flex-wrap gap-x-6 gap-y-2 rounded-2xl border border-line bg-white px-4 py-3 shadow-soft">
          {summary.map((s) => (
            <div key={s.label} className="min-w-[110px]">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted">{s.label}</dt>
              <dd className={`num text-lg font-semibold ${TONES[s.tone ?? 'neutral'].text}`}>{s.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </header>
  );
}

/** Segmented tabs (links) with optional counts. Scrolls sideways on phones. */
export function Tabs({ items }: { items: { href: string; label: string; count?: number; active: boolean; tone?: Tone }[] }) {
  return (
    <nav className="-mx-1 mb-4 overflow-x-auto px-1 pb-1" aria-label="Sections">
      <div className="inline-flex gap-1 rounded-2xl bg-[#EFEBE4] p-1">
        {items.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={t.active ? 'page' : undefined}
            className={`flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 text-sm font-medium transition ${
              t.active ? 'bg-white text-navy shadow-soft' : 'text-[#5E5447] hover:bg-white/60 hover:text-navy'
            }`}
          >
            {t.label}
            {t.count !== undefined && (
              <span
                className={`num min-w-[22px] rounded-full px-1.5 text-center text-xs font-semibold ${
                  t.active ? (t.count ? 'bg-maroon text-white' : 'bg-[#EFEBE4] text-muted') : 'bg-white/70 text-[#5E5447]'
                }`}
              >
                {t.count}
              </span>
            )}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** Small filter chips (links). */
export function Chips({ items, label }: { items: { href: string; label: string; active: boolean }[]; label?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {label && <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-muted">{label}</span>}
      {items.map((c) => (
        <Link
          key={c.href + c.label}
          href={c.href}
          aria-current={c.active ? 'true' : undefined}
          className={`min-h-[34px] rounded-full border px-3 py-1.5 text-xs font-medium transition ${
            c.active ? 'border-navy bg-navy text-white hover:text-white' : 'border-line bg-white text-navy hover:border-[#D9CBB0] hover:text-navy'
          }`}
        >
          {c.label}
        </Link>
      ))}
    </div>
  );
}

export function StatCard({
  icon,
  label,
  value,
  hint,
  href,
  tone = 'neutral',
}: {
  icon?: IconName;
  label: string;
  value: React.ReactNode;
  hint?: string;
  href?: string;
  tone?: Tone;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-medium text-muted">{label}</p>
        {icon && (
          <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${TONES[tone].soft} ${TONES[tone].text}`}>
            <Icon name={icon} size={17} />
          </span>
        )}
      </div>
      <p className={`num mt-1 text-2xl font-semibold tracking-tight ${tone === 'neutral' ? 'text-navy' : TONES[tone].text}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </>
  );
  const cls = 'block rounded-2xl border border-line bg-white p-4 shadow-soft';
  return href ? (
    <Link href={href} className={`${cls} card-hover text-navy hover:text-navy`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** White panel with an optional title row. */
export function Panel({
  title,
  action,
  children,
  className = '',
  pad = true,
}: {
  title?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  pad?: boolean;
}) {
  return (
    <section className={`overflow-hidden rounded-2xl border border-line bg-white shadow-soft ${className}`}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-2 border-b border-[#F0E9DC] px-4 py-3">
          {title && <h2 className="text-[15px] font-semibold text-navy">{title}</h2>}
          {action}
        </div>
      )}
      <div className={pad ? 'p-4' : ''}>{children}</div>
    </section>
  );
}

/** Label/value rows. */
export function KV({ rows, cols = 1 }: { rows: [React.ReactNode, React.ReactNode][]; cols?: 1 | 2 }) {
  return (
    <dl className={`grid gap-x-6 gap-y-2 text-sm ${cols === 2 ? 'sm:grid-cols-2' : ''}`}>
      {rows.map(([k, v], i) => (
        <div key={i} className="flex flex-col">
          <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted">{k}</dt>
          <dd className="break-words font-medium text-navy">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function EmptyState({ icon = 'check', title, body, action }: { icon?: IconName; title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-[#E0D5C2] bg-white/70 px-6 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F1F9F4] text-[#2E8B57]">
        <Icon name={icon} size={24} />
      </span>
      <p className="text-base font-semibold text-navy">{title}</p>
      {body && <p className="max-w-sm text-sm text-muted">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/* ---------- Loading placeholders ---------- */
export function Sk({ className = '' }: { className?: string }) {
  return <span className={`skeleton block ${className}`} aria-hidden="true" />;
}

export function PageSkeleton({ rows = 6, side = false }: { rows?: number; side?: boolean }) {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-4">
      <Sk className="h-8 w-56" />
      <Sk className="h-4 w-80 max-w-full" />
      <div className="flex gap-2">
        <Sk className="h-10 w-28" />
        <Sk className="h-10 w-28" />
        <Sk className="h-10 w-28" />
      </div>
      <div className={side ? 'grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]' : ''}>
        <div className="flex flex-col gap-2">
          {Array.from({ length: rows }, (_, i) => (
            <Sk key={i} className="h-[72px] w-full" />
          ))}
        </div>
        {side && <Sk className="hidden h-[420px] w-full lg:block" />}
      </div>
    </div>
  );
}
