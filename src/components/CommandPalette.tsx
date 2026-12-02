'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Icon } from './ui';
import { quickSearch } from '@/app/admin/search/actions';

type Hit = Awaited<ReturnType<typeof quickSearch>>[number];
const OPEN_EVENT = 'open-command-palette';

const TYPE_ICON = { order: 'file', seller: 'store', bulk: 'list', lr: 'truck', page: 'chevron' } as const;

/** Button that opens the palette. */
export function PaletteTrigger({ dark }: { dark?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
      className={`flex min-h-[44px] w-full max-w-md items-center gap-2 rounded-xl border px-3 text-left text-sm transition ${
        dark ? 'border-white/10 bg-white/10 text-[#C9D2E3]' : 'border-line bg-white text-muted shadow-soft hover:border-[#D9CBB0]'
      }`}
    >
      <Icon name="search" size={17} />
      <span className="flex-1 truncate">Search orders, phone, UTR, shop, LR…</span>
      {!dark && <span className="kbd">Ctrl K</span>}
    </button>
  );
}

/** Ctrl/⌘+K (or "/") quick search across orders, shops, bulk buyers, LR numbers and pages. */
export function CommandPalette({ nav }: { nav: { href: string; label: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [sel, setSel] = useState(0);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === '/' && !typing && !open) {
        e.preventDefault();
        setOpen(true);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => input.current?.focus(), 20);
    } else {
      setQ('');
      setHits([]);
      setSel(0);
    }
  }, [open]);

  // Debounced server search
  useEffect(() => {
    if (q.trim().length < 2) return setHits([]);
    const id = window.setTimeout(() => start(async () => setHits(await quickSearch(q))), 180);
    return () => window.clearTimeout(id);
  }, [q]);

  const pages: Hit[] = nav
    .filter((n) => !q || n.label.toLowerCase().includes(q.toLowerCase()))
    .slice(0, q ? 4 : 8)
    .map((n) => ({ type: 'page' as Hit['type'], title: n.label, sub: 'Go to page', href: n.href, status: '' }));
  const items = [...hits, ...pages];

  const go = (h: Hit | undefined) => {
    if (!h) return;
    setOpen(false);
    router.push(h.href);
  };

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[85] flex items-start justify-center p-3 pt-[10vh]">
      <div className="absolute inset-0 animate-fade-in bg-navy/40 backdrop-blur-[2px]" onClick={() => setOpen(false)} aria-hidden="true" />
      <div role="dialog" aria-modal="true" aria-label="Quick search" className="relative w-full max-w-xl animate-pop overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Icon name="search" className="text-muted" />
          <input
            ref={input}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSel((s) => Math.min(items.length - 1, s + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSel((s) => Math.max(0, s - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                go(items[sel]);
              } else if (e.key === 'Escape') {
                setOpen(false);
              }
            }}
            placeholder="Order no., phone, UTR, shop ID, BLK no., LR no., name…"
            className="h-14 min-w-0 flex-1 bg-transparent text-[15px] outline-none"
            aria-label="Search"
          />
          {pending && <span className="h-4 w-4 animate-spin rounded-full border-2 border-gold border-t-transparent" aria-hidden="true" />}
          <span className="kbd hidden sm:inline-flex">Esc</span>
        </div>
        <ul className="max-h-[55vh] overflow-y-auto p-2" role="listbox">
          {items.map((h, i) => (
            <li key={h.href + i} role="option" aria-selected={i === sel}>
              <button
                type="button"
                onMouseEnter={() => setSel(i)}
                onClick={() => go(h)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left ${i === sel ? 'bg-cream' : ''}`}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F1EEE8] text-[#5E5447]">
                  <Icon name={TYPE_ICON[h.type as keyof typeof TYPE_ICON] ?? 'chevron'} size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-navy">{h.title}</span>
                  <span className="block truncate text-xs text-muted">{h.sub}</span>
                </span>
                {h.status && <span className="shrink-0 rounded-full bg-[#F1EEE8] px-2 py-0.5 text-[11px] font-semibold capitalize text-[#5E5447]">{h.status}</span>}
              </button>
            </li>
          ))}
          {q.trim().length >= 2 && !pending && !hits.length && <li className="px-3 py-6 text-center text-sm text-muted">No orders, shops or LR numbers match &ldquo;{q}&rdquo;.</li>}
        </ul>
        <div className="flex gap-4 border-t border-line bg-[#FBF8F2] px-4 py-2 text-[11px] text-muted">
          <span>
            <span className="kbd">↑</span> <span className="kbd">↓</span> move
          </span>
          <span>
            <span className="kbd">Enter</span> open
          </span>
          <span>
            <span className="kbd">/</span> or <span className="kbd">Ctrl K</span> to search anywhere
          </span>
        </div>
      </div>
    </div>
  );
}
