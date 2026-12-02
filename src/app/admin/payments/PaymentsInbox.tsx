'use client';

import Link from 'next/link';
import Papa from 'papaparse';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { createClient } from '@/lib/supabase/client';
import { inr } from '@/lib/format';
import { buildRows, matchPayment, type MatchResult, type StatementRow } from '@/lib/statement-match';
import { Dialog, useConfirm, useToast } from '@/components/Feedback';
import { CopyButton, ProofPreview } from '@/components/admin/client';
import { Icon } from '@/components/ui';
import { confirmPayment, confirmPayments, getProofUrl, rejectPayment, remindUnpaid } from '../actions';

export interface PayRow {
  id: string;
  order_no: string;
  total: number;
  status: string;
  payment_method: 'upi' | 'bank_transfer';
  utr: string | null;
  hasProof: boolean;
  ship_name: string;
  ship_phone: string;
  ship_city: string;
  ship_state: string;
  order_type: 'retail' | 'bulk';
  buyer_shop_name: string | null;
  buyer_gstin: string | null;
  created_at: string;
  payment_submitted_at: string | null;
  confirmed_at: string | null;
  shops: { shop_id: string; subtotal: number }[];
  dupOf: string[];
}

const REJECT_REASONS = ['Amount does not match', 'UTR not found in bank statement', 'Screenshot unclear', 'Paid to the wrong account'];

const fmtRef = (r: string) => r.replace(/\s/g, '').replace(/(.{4})(?=.)/g, '$1 ');

function waiting(iso: string | null) {
  if (!iso) return { text: '', tone: 'neutral' as const };
  const h = (Date.now() - new Date(iso).getTime()) / 3600_000;
  const text = h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} d`;
  return { text, tone: h < 2 ? ('good' as const) : h < 6 ? ('warn' as const) : ('bad' as const) };
}

const AGE_CLS = {
  good: 'bg-[#E9F5EE] text-[#1D5A37]',
  warn: 'bg-[#FDF3DC] text-[#7A5410]',
  bad: 'bg-[#FCEBEB] text-[#8A1717]',
  neutral: 'bg-[#F1EEE8] text-[#5E5447]',
};

export function PaymentsInbox({ rows, tab }: { rows: PayRow[]; tab: 'verify' | 'unpaid' | 'today' }) {
  const router = useRouter();
  const ask = useConfirm();
  const toast = useToast();
  const [, startRefresh] = useTransition();

  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [selId, setSelId] = useState<string | null>(rows[0]?.id ?? null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [q, setQ] = useState('');
  const [checks, setChecks] = useState<Record<string, { amount: boolean; ref: boolean }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkAck, setBulkAck] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [statement, setStatement] = useState<{ name: string; rows: StatementRow[] } | null>(null);
  const [incoming, setIncoming] = useState(0);
  const [proofs, setProofs] = useState<Record<string, string | null>>({});
  const listRef = useRef<HTMLUListElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const visible = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/\s/g, '');
    return rows.filter(
      (r) =>
        !removed.has(r.id) &&
        (!s ||
          r.order_no.toLowerCase().includes(s) ||
          (r.utr ?? '').toLowerCase().includes(s) ||
          r.ship_phone.replace(/\D/g, '').includes(s) ||
          r.ship_name.toLowerCase().replace(/\s/g, '').includes(s) ||
          String(Math.round(r.total)).includes(s)),
    );
  }, [rows, removed, q]);

  const sel = visible.find((r) => r.id === selId) ?? visible[0] ?? null;

  const match = useCallback(
    (r: PayRow): MatchResult | null => (statement && r.utr ? matchPayment(statement.rows, r.utr, r.total) : statement ? { status: 'not_found' } : null),
    [statement],
  );

  // Screenshot link only for the payment being viewed
  useEffect(() => {
    if (!sel?.hasProof || sel.id in proofs) return;
    getProofUrl(sel.id).then((u) => setProofs((p) => ({ ...p, [sel.id]: u })));
  }, [sel?.id, sel?.hasProof, proofs]);

  // Live updates from other admins and new submissions
  useEffect(() => {
    const supabase = createClient();
    const ids = new Set(rows.map((r) => r.id));
    const channel = supabase
      .channel(`admin-payments-${tab}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, (payload) => {
        const n = payload.new as { id?: string; status?: string; order_no?: string } | null;
        if (!n?.id) return;
        const wantStatus = tab === 'verify' ? 'payment_submitted' : tab === 'unpaid' ? 'payment_pending' : 'confirmed';
        if (ids.has(n.id) && n.status !== wantStatus && tab !== 'today') {
          setRemoved((s) => {
            if (s.has(n.id!)) return s;
            toast({ text: `${n.order_no ?? 'An order'} was just handled by another admin.`, tone: 'info' });
            return new Set(s).add(n.id!);
          });
        } else if (!ids.has(n.id) && n.status === wantStatus) {
          ids.add(n.id);
          setIncoming((c) => c + 1);
        }
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [rows, tab, toast]);

  const moveSel = (d: number) => {
    if (!visible.length) return;
    const i = Math.max(0, visible.findIndex((r) => r.id === sel?.id));
    const next = visible[Math.min(visible.length - 1, Math.max(0, i + d))];
    setSelId(next.id);
    listRef.current?.querySelector(`[data-id="${next.id}"]`)?.scrollIntoView({ block: 'nearest' });
  };

  /** Remove now, move to the next payment, and put the row back if the server says no. */
  const optimistic = (id: string) => {
    const i = visible.findIndex((r) => r.id === id);
    const next = visible[i + 1] ?? visible[i - 1] ?? null;
    setRemoved((s) => new Set(s).add(id));
    setSelId(next?.id ?? null);
    if (!next) setMobileOpen(false);
    return () =>
      setRemoved((s) => {
        const c = new Set(s);
        c.delete(id);
        return c;
      });
  };

  const doConfirm = async (r: PayRow) => {
    const m = match(r);
    const ok = await ask({
      title: `Confirm ${inr(r.total)} received?`,
      tone: 'success',
      confirmLabel: 'Confirm payment',
      body: (
        <>
          <p>
            <strong>{r.order_no}</strong> · {r.ship_name} · {r.payment_method === 'bank_transfer' ? 'Bank transfer' : 'UPI'}
          </p>
          {r.utr && (
            <p>
              Reference <span className="ref font-semibold text-navy">{fmtRef(r.utr)}</span>
            </p>
          )}
          {m?.status === 'matched' && <p className="font-medium text-[#1D5A37]">✓ Found in your bank statement with the same amount.</p>}
          {m && m.status !== 'matched' && <p className="font-medium text-[#8A1717]">⚠ Not matched in the bank statement you loaded. Check by eye.</p>}
          {r.dupOf.length > 0 && <p className="font-medium text-[#8A1717]">⚠ This reference is also on {r.dupOf.join(', ')}.</p>}
          <p className="text-muted">The shops start packing and the customer gets the invoice on WhatsApp. This can&apos;t be undone.</p>
        </>
      ),
    });
    if (!ok) return;
    setBusy(r.id);
    const undo = optimistic(r.id);
    const res = await confirmPayment(r.id);
    setBusy(null);
    if (res.error) {
      undo();
      setSelId(r.id);
      toast({ text: res.error, tone: 'error' });
    } else {
      toast(`${r.order_no} confirmed · invoice sent`);
      startRefresh(() => router.refresh());
    }
  };

  const doReject = async (r: PayRow) => {
    const reason = await ask({
      title: `Reject payment for ${r.order_no}?`,
      tone: 'danger',
      confirmLabel: 'Reject payment',
      body: <p>The customer is told on WhatsApp with your reason, and the order is cancelled.</p>,
      reason: { label: 'Reason for the customer', presets: REJECT_REASONS },
    });
    if (typeof reason !== 'string' || !reason) return;
    const undo = optimistic(r.id);
    const res = await rejectPayment(r.id, reason);
    if (res.error) {
      undo();
      toast({ text: res.error, tone: 'error' });
    } else {
      toast({ text: `${r.order_no} rejected. The customer was told why.`, tone: 'info' });
      startRefresh(() => router.refresh());
    }
  };

  const doRemind = async (r: PayRow) => {
    setBusy(r.id);
    const res = await remindUnpaid(r.id);
    setBusy(null);
    toast(res.error ? { text: res.error, tone: 'error' } : `Reminder queued for ${r.ship_name}`);
  };

  const loadStatement = (file: File) => {
    Papa.parse<string[]>(file, {
      skipEmptyLines: true,
      complete: (res) => {
        const parsed = buildRows(res.data as string[][]);
        if (!parsed.length) return toast({ text: "Couldn't read that file. Download the statement as CSV from your bank and try again.", tone: 'error' });
        setStatement({ name: file.name, rows: parsed });
        const matched = rows.filter((r) => r.utr && matchPayment(parsed, r.utr, r.total).status === 'matched').length;
        toast({ text: `Statement loaded: ${matched} of ${rows.length} payments matched.`, tone: 'info' });
      },
      error: () => toast({ text: "Couldn't read that file. Save it as CSV and try again.", tone: 'error' }),
    });
  };

  // Keyboard: J/K or ↑/↓ move · C confirm · R reject · X select · Enter opens on phones
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(t?.tagName) || document.querySelector('[role="dialog"]') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'j' || e.key === 'ArrowDown') {
        e.preventDefault();
        moveSel(1);
      } else if (e.key === 'k' || e.key === 'ArrowUp') {
        e.preventDefault();
        moveSel(-1);
      } else if (e.key === 'c' && sel && tab !== 'today') {
        e.preventDefault();
        doConfirm(sel);
      } else if (e.key === 'r' && sel && tab === 'verify') {
        e.preventDefault();
        doReject(sel);
      } else if (e.key === 'x' && sel && selectMode) {
        e.preventDefault();
        togglePick(sel.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const togglePick = (id: string) =>
    setPicked((p) => {
      const c = new Set(p);
      if (c.has(id)) c.delete(id);
      else c.add(id);
      return c;
    });

  const pickedRows = visible.filter((r) => picked.has(r.id));
  const unmatchedPicked = pickedRows.filter((r) => match(r)?.status !== 'matched');

  const runBulk = async () => {
    setBulkBusy(true);
    const ids = pickedRows.map((r) => r.id);
    setRemoved((s) => new Set([...Array.from(s), ...ids]));
    const res = await confirmPayments(ids);
    setBulkBusy(false);
    setBulkOpen(false);
    setPicked(new Set());
    setSelectMode(false);
    if (res.failed.length) {
      setRemoved((s) => {
        const c = new Set(s);
        res.failed.forEach((f) => c.delete(f.id));
        return c;
      });
      toast({ text: `${res.done.length} confirmed, ${res.failed.length} failed: ${res.failed[0].error}`, tone: 'error' });
    } else toast(`${res.done.length} payments confirmed · invoices sent`);
    startRefresh(() => router.refresh());
  };

  const toolbar = (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <label className="flex min-h-[44px] min-w-[200px] flex-1 items-center gap-2 rounded-xl border border-line bg-white px-3 shadow-soft focus-within:border-gold focus-within:shadow-glow">
        <Icon name="search" size={16} className="text-muted" />
        <span className="sr-only">Filter this list</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by order, UTR, phone, name, amount" className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none" />
        {q && (
          <button type="button" onClick={() => setQ('')} className="text-muted" aria-label="Clear filter">
            ✕
          </button>
        )}
      </label>
      {tab === 'verify' && (
        <>
          <input ref={fileRef} type="file" accept=".csv,text/csv,text/plain" className="sr-only" onChange={(e) => e.target.files?.[0] && loadStatement(e.target.files[0])} />
          {statement ? (
            <span className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[#CBE6D6] bg-[#F1F9F4] px-3 text-xs font-semibold text-[#1D5A37]">
              <Icon name="check" size={15} /> {statement.name}
              <button type="button" className="ml-1 text-[#1D5A37]/70 hover:text-[#1D5A37]" onClick={() => setStatement(null)} aria-label="Remove statement">
                ✕
              </button>
            </span>
          ) : (
            <button type="button" onClick={() => fileRef.current?.click()} className="btn-ghost min-h-[44px] text-xs" title="Your bank statement stays on this computer. It is never uploaded.">
              <Icon name="upload" size={15} /> Match bank statement
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setSelectMode((s) => !s);
              setPicked(new Set());
            }}
            className={`btn-ghost min-h-[44px] text-xs ${selectMode ? '!border-navy !bg-navy !text-white' : ''}`}
          >
            <Icon name="check" size={15} /> {selectMode ? 'Done selecting' : 'Select several'}
          </button>
        </>
      )}
    </div>
  );

  if (!visible.length)
    return (
      <>
        {toolbar}
        {incoming > 0 && <NewPill n={incoming} onClick={() => { setIncoming(0); router.refresh(); }} />}
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-[#E0D5C2] bg-white/70 px-6 py-14 text-center">
          <span className="text-4xl" aria-hidden="true">🎉</span>
          <p className="text-lg font-semibold text-navy">{q ? 'Nothing matches that filter' : tab === 'verify' ? 'All caught up' : tab === 'unpaid' ? 'No unpaid orders' : 'Nothing confirmed yet today'}</p>
          <p className="text-sm text-muted">{tab === 'verify' && !q ? 'New payments appear here by themselves as customers submit them.' : ''}</p>
        </div>
      </>
    );

  return (
    <>
      {toolbar}
      {incoming > 0 && <NewPill n={incoming} onClick={() => { setIncoming(0); router.refresh(); }} />}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(320px,0.9fr)_minmax(0,1.25fr)]">
        {/* ------- List ------- */}
        <ul ref={listRef} className="flex flex-col gap-2 lg:max-h-[calc(100vh-260px)] lg:overflow-y-auto lg:pr-1" aria-label="Payments">
          {visible.map((r) => {
            const w = waiting(tab === 'verify' ? r.payment_submitted_at : tab === 'unpaid' ? r.created_at : null);
            const m = match(r);
            const active = sel?.id === r.id;
            return (
              <li key={r.id} data-id={r.id} className="animate-slide-in">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (selectMode) return togglePick(r.id);
                    setSelId(r.id);
                    setMobileOpen(true);
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && (setSelId(r.id), setMobileOpen(true))}
                  className={`group flex cursor-pointer items-center gap-3 rounded-2xl border bg-white px-4 py-3 shadow-soft transition ${
                    active ? 'border-gold ring-2 ring-gold/25' : 'border-line hover:border-[#D9CBB0]'
                  }`}
                >
                  {selectMode && (
                    <input
                      type="checkbox"
                      className="h-5 w-5 shrink-0 accent-leaf"
                      checked={picked.has(r.id)}
                      onChange={() => togglePick(r.id)}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Select ${r.order_no}`}
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="num text-[17px] font-bold tracking-tight text-navy">{inr(r.total)}</p>
                      {w.text && <span className={`num shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${AGE_CLS[w.tone]}`}>{w.text}</span>}
                    </div>
                    <p className="truncate text-[13px] text-[#4A4238]">
                      <span className="font-semibold text-navy">{r.order_no}</span> · {r.order_type === 'bulk' ? r.buyer_shop_name ?? r.ship_name : r.ship_name}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <MethodTag m={r.payment_method} />
                      {r.order_type === 'bulk' && <Tag cls="bg-[#EAF0FA] text-[#1E3A6B]">BULK</Tag>}
                      {r.dupOf.length > 0 && <Tag cls="bg-[#FCEBEB] text-[#8A1717]">⚠ Duplicate ref</Tag>}
                      {m?.status === 'matched' && <Tag cls="bg-[#E9F5EE] text-[#1D5A37]">✓ In statement</Tag>}
                      {m?.status === 'amount_differs' && <Tag cls="bg-[#FCEBEB] text-[#8A1717]">Amount differs</Tag>}
                      {m?.status === 'not_found' && <Tag cls="bg-[#FDF3DC] text-[#7A5410]">Not in statement</Tag>}
                    </div>
                  </div>
                  <Icon name="chevron" size={16} className="hidden shrink-0 text-[#C9BFAE] lg:block" />
                </div>
              </li>
            );
          })}
          {rows.length >= 200 && <li className="px-2 py-2 text-center text-xs text-muted">Showing the oldest 200. Confirm some to see more.</li>}
        </ul>

        {/* ------- Detail (desktop) ------- */}
        <div className="sticky top-20 hidden lg:block">
          {sel && (
            <Detail
              r={sel}
              tab={tab}
              match={match(sel)}
              proof={proofs[sel.id]}
              checks={checks[sel.id]}
              setChecks={(c) => setChecks((x) => ({ ...x, [sel.id]: c }))}
              busy={busy === sel.id}
              onConfirm={() => doConfirm(sel)}
              onReject={() => doReject(sel)}
              onRemind={() => doRemind(sel)}
            />
          )}
          <p className="mt-3 text-center text-xs text-muted">
            <span className="kbd">J</span> <span className="kbd">K</span> move · <span className="kbd">C</span> confirm
            {tab === 'verify' && (
              <>
                {' '}
                · <span className="kbd">R</span> reject
              </>
            )}{' '}
            · <span className="kbd">/</span> search
          </p>
        </div>
      </div>

      {/* ------- Detail (phone): full-screen sheet ------- */}
      {mobileOpen && sel && !selectMode && (
        <div className="fixed inset-0 z-[70] flex animate-sheet flex-col bg-[#F6F4EF] lg:hidden" role="dialog" aria-modal="true" aria-label={`Payment ${sel.order_no}`}>
          <div className="flex min-h-[56px] items-center gap-2 border-b border-line bg-white px-2">
            <button type="button" onClick={() => setMobileOpen(false)} className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-cream" aria-label="Back to list">
              <Icon name="back" />
            </button>
            <p className="flex-1 font-semibold">{sel.order_no}</p>
            <button type="button" onClick={() => moveSel(1)} className="h-11 rounded-full px-3 text-sm font-medium text-maroon">
              Next ›
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-3 pb-28">
            <Detail
              r={sel}
              tab={tab}
              match={match(sel)}
              proof={proofs[sel.id]}
              checks={checks[sel.id]}
              setChecks={(c) => setChecks((x) => ({ ...x, [sel.id]: c }))}
              busy={busy === sel.id}
              onConfirm={() => doConfirm(sel)}
              onReject={() => doReject(sel)}
              onRemind={() => doRemind(sel)}
              mobile
            />
          </div>
        </div>
      )}

      {/* ------- Bulk selection bar ------- */}
      {selectMode && (
        <div className="fixed inset-x-0 bottom-[60px] z-[60] px-3 md:bottom-4 md:left-64">
          <div className="mx-auto flex max-w-3xl animate-sheet items-center gap-3 rounded-2xl bg-navy px-4 py-3 text-white shadow-2xl">
            <p className="flex-1 text-sm">
              <strong className="num">{pickedRows.length}</strong> selected · <span className="num">{inr(pickedRows.reduce((t, r) => t + r.total, 0))}</span>
            </p>
            <button type="button" className="text-xs font-semibold text-[#C9D2E3] hover:text-white" onClick={() => setPicked(new Set(visible.filter((r) => match(r)?.status === 'matched').map((r) => r.id)))} disabled={!statement}>
              {statement ? 'Pick all matched' : ''}
            </button>
            <button type="button" className="btn-green min-h-[44px]" disabled={!pickedRows.length} onClick={() => { setBulkAck(false); setBulkOpen(true); }}>
              Confirm {pickedRows.length || ''}
            </button>
          </div>
        </div>
      )}

      <Dialog
        open={bulkOpen}
        onClose={() => !bulkBusy && setBulkOpen(false)}
        title={`Confirm ${pickedRows.length} payments · ${inr(pickedRows.reduce((t, r) => t + r.total, 0))}?`}
        wide
        footer={
          <>
            <button type="button" className="btn-ghost min-h-[48px]" onClick={() => setBulkOpen(false)} disabled={bulkBusy}>
              Cancel
            </button>
            <button type="button" className="btn-green min-h-[48px]" disabled={bulkBusy || (unmatchedPicked.length > 0 && !bulkAck)} onClick={runBulk}>
              {bulkBusy ? 'Confirming…' : `Confirm all ${pickedRows.length}`}
            </button>
          </>
        }
      >
        <p className="mb-2">One by one is safest. Check this list once more: each order goes to the shops and each customer gets an invoice.</p>
        <ul className="divide-y divide-line rounded-xl border border-line">
          {pickedRows.map((r) => {
            const m = match(r);
            return (
              <li key={r.id} className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="min-w-0">
                  <span className="block font-semibold text-navy">
                    {r.order_no} · <span className="num">{inr(r.total)}</span>
                  </span>
                  <span className="ref block truncate text-xs text-muted">{r.utr ? fmtRef(r.utr) : 'no reference'}</span>
                </span>
                {m?.status === 'matched' ? <Tag cls="bg-[#E9F5EE] text-[#1D5A37]">✓ Matched</Tag> : <Tag cls="bg-[#FCEBEB] text-[#8A1717]">Not matched</Tag>}
              </li>
            );
          })}
        </ul>
        {unmatchedPicked.length > 0 && (
          <label className="mt-3 flex items-start gap-2 rounded-xl bg-[#FCEBEB] p-3 font-medium text-[#8A1717]">
            <input type="checkbox" className="mt-0.5 h-5 w-5 accent-maroon" checked={bulkAck} onChange={(e) => setBulkAck(e.target.checked)} />
            {unmatchedPicked.length} of these {statement ? "weren't found in your bank statement" : "haven't been matched (no statement loaded)"}. I&apos;ve checked them myself.
          </label>
        )}
      </Dialog>
    </>
  );
}

function Detail({
  r,
  tab,
  match,
  proof,
  checks,
  setChecks,
  busy,
  onConfirm,
  onReject,
  onRemind,
  mobile,
}: {
  r: PayRow;
  tab: 'verify' | 'unpaid' | 'today';
  match: MatchResult | null;
  proof: string | null | undefined;
  checks?: { amount: boolean; ref: boolean };
  setChecks: (c: { amount: boolean; ref: boolean }) => void;
  busy: boolean;
  onConfirm: () => void;
  onReject: () => void;
  onRemind: () => void;
  mobile?: boolean;
}) {
  const auto = match?.status === 'matched';
  const c = checks ?? { amount: auto, ref: auto };
  const ready = tab !== 'verify' || (c.amount && c.ref) || auto;
  const w = waiting(tab === 'verify' ? r.payment_submitted_at : r.created_at);

  return (
    <article className="flex animate-fade-in flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-soft">
      <div className="flex flex-col gap-3 border-b border-[#F0E9DC] bg-gradient-to-b from-[#FFFBF4] to-white p-5">
        <div className="flex flex-wrap items-center gap-2">
          <MethodTag m={r.payment_method} />
          {r.order_type === 'bulk' && <Tag cls="bg-[#EAF0FA] text-[#1E3A6B]">BULK ORDER</Tag>}
          {w.text && tab !== 'today' && <Tag cls={AGE_CLS[w.tone]}>Waiting {w.text}</Tag>}
          <Link href={`/admin/orders/${r.id}`} className="ml-auto text-xs font-semibold">
            Open order →
          </Link>
        </div>
        <p className="num text-[40px] font-bold leading-none tracking-tight text-navy">{inr(r.total)}</p>
        <p className="text-sm text-[#4A4238]">
          <span className="font-semibold text-navy">{r.order_no}</span> · placed {new Date(r.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
        </p>
        {r.utr ? (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white px-3 py-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted">{r.payment_method === 'bank_transfer' ? 'Bank ref' : 'UTR'}</span>
            <span className="ref flex-1 text-lg font-semibold text-navy">{fmtRef(r.utr)}</span>
            <CopyButton value={r.utr} />
          </div>
        ) : (
          tab !== 'unpaid' && <p className="text-sm text-muted">No reference entered.</p>
        )}
        {r.dupOf.length > 0 && (
          <p className="flex items-start gap-2 rounded-xl bg-[#FCEBEB] px-3 py-2 text-sm font-medium text-[#8A1717]">
            <Icon name="alert" size={17} className="mt-0.5 shrink-0" /> Possible duplicate: this reference is also on {r.dupOf.join(', ')}.
          </p>
        )}
        {match && (
          <p
            className={`flex items-start gap-2 rounded-xl px-3 py-2 text-sm font-medium ${
              match.status === 'matched' ? 'bg-[#E9F5EE] text-[#1D5A37]' : match.status === 'amount_differs' ? 'bg-[#FCEBEB] text-[#8A1717]' : 'bg-[#FDF3DC] text-[#7A5410]'
            }`}
          >
            <Icon name={match.status === 'matched' ? 'check' : 'alert'} size={17} className="mt-0.5 shrink-0" />
            {match.status === 'matched'
              ? 'Found in your bank statement with the same amount.'
              : match.status === 'amount_differs'
                ? `Reference found, but the statement shows ${match.seen?.map((a) => inr(a)).join(' / ')}.`
                : 'Not found in the bank statement you loaded.'}
          </p>
        )}
      </div>

      <div className="grid gap-4 p-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">{r.payment_method === 'bank_transfer' ? 'Receipt' : 'Screenshot'}</p>
          {r.hasProof ? (
            proof === undefined ? (
              <span className="skeleton block aspect-[3/4] w-full" />
            ) : proof ? (
              <ProofPreview url={proof} alt={`Payment proof for ${r.order_no}`} className="aspect-[3/4] w-full" />
            ) : (
              <p className="text-sm text-muted">Couldn&apos;t load the file.</p>
            )
          ) : (
            <p className="flex aspect-[3/2] items-center justify-center rounded-xl border border-dashed border-line text-sm text-muted">No screenshot uploaded</p>
          )}
        </div>
        <div className="flex flex-col gap-3 text-sm">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Customer</p>
            <p className="font-semibold text-navy">{r.order_type === 'bulk' && r.buyer_shop_name ? r.buyer_shop_name : r.ship_name}</p>
            <a href={`tel:${r.ship_phone}`} className="num inline-flex items-center gap-1 font-medium">
              <Icon name="phone" size={14} /> {r.ship_phone}
            </a>
            <p className="text-muted">
              {r.ship_city}, {r.ship_state}
            </p>
            {r.buyer_gstin && <p className="ref text-xs text-muted">GSTIN {r.buyer_gstin}</p>}
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Shops</p>
            <ul className="mt-1 flex flex-col gap-1">
              {r.shops.map((s) => (
                <li key={s.shop_id} className="flex justify-between gap-2">
                  <span>Shop {s.shop_id}</span>
                  <span className="num font-medium">{inr(s.subtotal)}</span>
                </li>
              ))}
            </ul>
          </div>
          {tab === 'verify' && (
            <fieldset className="mt-auto flex flex-col gap-1.5 rounded-xl bg-[#FBF8F2] p-3">
              <legend className="sr-only">Checks</legend>
              <label className="flex min-h-[36px] items-center gap-2">
                <input type="checkbox" className="h-5 w-5 accent-leaf" checked={c.amount} onChange={(e) => setChecks({ ...c, amount: e.target.checked })} />
                <span>
                  <span className="num font-semibold">{inr(r.total)}</span> arrived in my bank
                </span>
              </label>
              <label className="flex min-h-[36px] items-center gap-2">
                <input type="checkbox" className="h-5 w-5 accent-leaf" checked={c.ref} onChange={(e) => setChecks({ ...c, ref: e.target.checked })} />
                The reference matches my statement
              </label>
            </fieldset>
          )}
        </div>
      </div>

      {tab !== 'today' && (
        <div className={`flex gap-2 border-t border-line bg-[#FBF8F2] p-3 ${mobile ? 'fixed inset-x-0 bottom-0 z-10 bg-white pb-[max(12px,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-12px_rgba(0,0,0,.2)]' : ''}`}>
          {tab === 'verify' ? (
            <button type="button" className="btn-ghost min-h-[52px] flex-1 sm:flex-none" onClick={onReject} disabled={busy}>
              Reject
            </button>
          ) : (
            <button type="button" className="btn-ghost min-h-[52px] flex-1 sm:flex-none" onClick={onRemind} disabled={busy}>
              <Icon name="bell" size={16} /> Send reminder
            </button>
          )}
          <button
            type="button"
            className="btn-green min-h-[52px] flex-[2] text-base"
            onClick={onConfirm}
            disabled={busy || !ready}
            title={ready ? undefined : 'Tick both checks first'}
          >
            {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" /> : <Icon name="check" size={18} />}
            {ready ? `Confirm ${inr(r.total)}` : 'Tick both checks to confirm'}
          </button>
        </div>
      )}
    </article>
  );
}

function MethodTag({ m }: { m: 'upi' | 'bank_transfer' }) {
  return m === 'bank_transfer' ? <Tag cls="bg-[#EAF0FA] text-[#1E3A6B]">🏦 Bank transfer</Tag> : <Tag cls="bg-[#F1EEE8] text-[#4A4238]">UPI</Tag>;
}

function Tag({ cls, children }: { cls: string; children: React.ReactNode }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${cls}`}>{children}</span>;
}

function NewPill({ n, onClick }: { n: number; onClick: () => void }) {
  return (
    <div className="sticky top-16 z-20 mb-3 flex justify-center">
      <button type="button" onClick={onClick} className="animate-pop rounded-full bg-navy px-4 py-2 text-sm font-semibold text-white shadow-lift">
        ↑ {n} new payment{n > 1 ? 's' : ''} · show
      </button>
    </div>
  );
}
