'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export type LiveTable = { table: 'orders' | 'sub_orders' | 'sellers' | 'refunds' | 'payouts'; filter?: string };

/**
 * Re-renders the page (router.refresh, no reload) when any of these rows change, e.g. an admin confirms a
 * payment or a seller marks a parcel packed. Supabase Realtime applies RLS, so each person only hears about
 * rows they're allowed to see (tables are added to Realtime in 0006 and 0018).
 * Also refreshes when the tab comes back into view, in case an update arrived while the phone was asleep.
 */
export function LiveRefresh({ tables, delay = 600 }: { tables: LiveTable[]; delay?: number }) {
  const router = useRouter();
  const timer = useRef<number>();
  const key = JSON.stringify(tables);

  useEffect(() => {
    const list = JSON.parse(key) as LiveTable[];
    const refresh = () => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => router.refresh(), delay);
    };
    const supabase = createClient();
    let channel = supabase.channel(`live-${Math.random().toString(36).slice(2)}`);
    for (const t of list) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: t.table, ...(t.filter ? { filter: t.filter } : {}) }, refresh);
    }
    channel.subscribe();
    let hiddenAt = 0;
    const onVisible = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 15_000) refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer.current);
      document.removeEventListener('visibilitychange', onVisible);
      supabase.removeChannel(channel);
    };
  }, [key, delay, router]);

  return null;
}
