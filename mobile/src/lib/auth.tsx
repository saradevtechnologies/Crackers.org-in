import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from './supabase';

export type Role = 'customer' | 'seller' | 'admin';
export interface Me {
  id: string;
  role: Role;
  full_name: string | null;
  phone: string | null;
  account_type: 'customer' | 'bulk';
}

interface AuthState {
  /** true until the saved session, and the profile for it, have been read. */
  loading: boolean;
  session: Session | null;
  me: Me | null;
  reloadMe: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [started, setStarted] = useState(false);
  /** The user id `me` was loaded for: while it differs from the session's, the profile is still loading. */
  const [meFor, setMeFor] = useState<string | null>(null);

  const loadMe = useCallback(async (s: Session | null) => {
    if (!s) {
      setMe(null);
      setMeFor(null);
      return;
    }
    const { data } = await supabase.from('profiles').select('id, role, full_name, phone, account_type').eq('id', s.user.id).maybeSingle();
    setMe((data as Me | null) ?? null);
    setMeFor(s.user.id);
  }, []);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      setSession(data.session);
      await loadMe(data.session);
      if (alive) setStarted(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      // Token refreshes don't change who is signed in: only reload the profile on sign-in / sign-out.
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') loadMe(s);
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [loadMe]);

  const value: AuthState = {
    loading: !started || (!!session && meFor !== session.user.id),
    session,
    me,
    reloadMe: async () => loadMe((await supabase.auth.getSession()).data.session),
    signOut: async () => {
      await supabase.auth.signOut({ scope: 'local' }); // this phone only; the website stays signed in
      setMe(null);
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}

/** Where a signed-in person belongs. */
export function homeFor(me: Me | null): '/login' | '/login/name' | '/seller' | '/admin' | '/shop' {
  if (!me) return '/login';
  if (me.role === 'seller') return '/seller';
  if (me.role === 'admin') return '/admin';
  return me.full_name ? '/shop' : '/login/name';
}
