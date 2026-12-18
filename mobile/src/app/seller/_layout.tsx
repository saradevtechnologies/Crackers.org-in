import { Redirect, Tabs } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccountScreen } from '@/components/Account';
import { Loading } from '@/components/ui';
import { tabIcon } from '@/components/TabIcon';
import { homeFor, useAuth } from '@/lib/auth';
import { SellerCtx, type MySeller } from '@/lib/seller';
import { supabase } from '@/lib/supabase';
import { C } from '@/lib/theme';

/** Seller area: only sellers, and only approved shops see orders (same as the website). */
export default function SellerLayout() {
  const { loading, session, me } = useAuth();
  const [seller, setSeller] = useState<MySeller | null | undefined>(undefined);

  useEffect(() => {
    if (!me || me.role !== 'seller') return;
    supabase
      .from('sellers')
      .select('id, shop_id, company_name, status')
      .eq('user_id', me.id)
      .maybeSingle()
      .then(({ data }) => setSeller((data as MySeller | null) ?? null));
  }, [me]);

  if (loading) return <Loading />;
  if (!session || me?.role !== 'seller') return <Redirect href={session ? homeFor(me) : '/login'} />;
  if (seller === undefined) return <Loading />;
  if (!seller || seller.status !== 'approved') {
    const why = !seller
      ? "We couldn't find your shop. Contact support."
      : seller.status === 'pending'
        ? `Shop ${seller.shop_id} is under review. We'll tell you on WhatsApp when it's approved.`
        : `Shop ${seller.shop_id} is ${seller.status}. Contact support.`;
    return <AccountScreen extra={why} />;
  }

  return (
    <SellerCtx.Provider value={seller}>
      <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: C.maroon }}>
        <Tabs.Screen name="index" options={{ title: 'Orders', tabBarIcon: tabIcon('📦') }} />
        <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: tabIcon('🏪') }} />
      </Tabs>
    </SellerCtx.Provider>
  );
}
