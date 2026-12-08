'use client';

import { useEffect } from 'react';

export function SwRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
      return;
    }
    // Dev: a worker left over from `npm start` on the same address would keep serving old JavaScript
    // (dev file names don't change between edits), causing hydration errors. Remove it and its cache.
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => {
        if (!regs.length) return;
        return Promise.all(regs.map((r) => r.unregister()))
          .then(() => caches.keys())
          .then((keys) => Promise.all(keys.filter((k) => k.startsWith('crackers-')).map((k) => caches.delete(k))))
          .then(() => window.location.reload());
      })
      .catch(() => {});
  }, []);
  return null;
}
