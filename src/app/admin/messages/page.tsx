import { PageHeader } from '@/components/admin/kit';
import { requireAdmin } from '@/lib/auth';
import { dateTime } from '@/lib/format';
import { Empty } from '@/components/ui';
import { cleanSearch, listHref, NoMatches, pageOf, Pager, rangeOf, SearchBox, FilterChips } from '@/components/ListControls';

export const metadata = { title: 'Contact messages' };

type Message = { id: string; name: string; phone: string; message: string; created_at: string };

/** Messages from the /contact form, newest first. RLS lets only admins read them. */
export default async function ContactMessages({ searchParams }: { searchParams: { q?: string; period?: string; page?: string } }) {
  const { supabase } = await requireAdmin();
  const q = cleanSearch(searchParams.q);
  const page = pageOf(searchParams.page);
  const PERIODS = [
    { key: '7d', label: 'Last 7 days', days: 7 },
    { key: '30d', label: 'Last 30 days', days: 30 },
  ];
  const period = PERIODS.find((x) => x.key === searchParams.period);
  let list = supabase.from('contact_messages').select('id, name, phone, message, created_at', { count: 'exact' }).order('created_at', { ascending: false });
  if (q) list = list.or(`name.ilike.%${q}%,phone.ilike.%${q}%,message.ilike.%${q}%`);
  if (period) list = list.gte('created_at', new Date(Date.now() - period.days * 86400_000).toISOString());
  const { data, error, count: total } = await list.range(...rangeOf(page));
  const cur = { q, period: period?.key };
  const href = (patch: Record<string, string | null>) => listHref('/admin/messages', cur, patch);
  const rows = (data ?? []) as Message[];

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <PageHeader icon="phone" title="Contact messages" sub="Sent from the Contact page. Call or WhatsApp the customer back." />
      <SearchBox q={q} placeholder="Name, phone or message text" keep={{ period: period?.key }} />
      <FilterChips
        label="Sent"
        items={[{ href: href({ period: null }), label: 'Any time', active: !period }, ...PERIODS.map((x) => ({ href: href({ period: x.key }), label: x.label, active: period?.key === x.key }))]}
      />
      {error ? (
        <p className="rounded-xl bg-maroon-light px-4 py-3 text-sm text-maroon-dark">Messages can&apos;t be loaded yet. Run supabase/migrations/0016_contact.sql.</p>
      ) : rows.length ? (
        <ol className="flex flex-col gap-3">
          {rows.map((m) => {
            const digits = m.phone.replace(/\D/g, '');
            return (
              <li key={m.id} className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-4 text-sm shadow-soft">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-semibold text-navy">{m.name}</p>
                  <p className="text-xs text-muted">{dateTime(m.created_at)}</p>
                </div>
                <p className="whitespace-pre-wrap break-words text-[#4A4238]">{m.message}</p>
                <div className="flex flex-wrap gap-3">
                  <a href={`tel:+${digits}`} className="font-medium">
                    📞 {m.phone}
                  </a>
                  <a href={`https://wa.me/${digits}`} target="_blank" rel="noopener noreferrer" className="font-medium">
                    WhatsApp
                  </a>
                </div>
              </li>
            );
          })}
        </ol>
      ) : q || period ? (
        <NoMatches filtered clearHref="/admin/messages" empty="" />
      ) : (
        <Empty title="No messages yet" />
      )}
      {!error && <Pager page={page} total={total ?? 0} href={(n) => href({ page: String(n) })} />}
    </div>
  );
}
