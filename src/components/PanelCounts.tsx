'use client';

import { createContext, useContext, useEffect, useState } from 'react';

/**
 * Menu badge counts arrive after the page has rendered (streamed), so the panel never waits on them.
 * <SetCounts> is rendered inside a Suspense boundary by the layout and pushes the numbers into this context.
 */
type Counts = Record<string, number>;
const Ctx = createContext<{ counts: Counts; set: (c: Counts) => void }>({ counts: {}, set: () => {} });

export function CountsProvider({ children }: { children: React.ReactNode }) {
  const [counts, set] = useState<Counts>({});
  return <Ctx.Provider value={{ counts, set }}>{children}</Ctx.Provider>;
}

export function useCount(key?: string, fallback?: number) {
  const { counts } = useContext(Ctx);
  return key ? counts[key] ?? fallback ?? 0 : fallback ?? 0;
}

export function useTotalCount() {
  const { counts } = useContext(Ctx);
  return Object.values(counts).reduce((a, b) => a + b, 0);
}

export function SetCounts({ counts }: { counts: Counts }) {
  const { set } = useContext(Ctx);
  useEffect(() => set(counts), [counts, set]);
  return null;
}

export function CountBadge({ countKey, fallback, className = '' }: { countKey?: string; fallback?: number; className?: string }) {
  const n = useCount(countKey, fallback);
  if (!n) return null;
  return <span className={`num min-w-[20px] rounded-full bg-gold px-1.5 text-center text-[11px] font-bold text-gold-text ${className}`}>{n}</span>;
}

export function TotalBadge() {
  const n = useTotalCount();
  if (!n) return null;
  return <span className="num rounded-full bg-gold px-1.5 text-xs font-bold text-gold-text">{n}</span>;
}
