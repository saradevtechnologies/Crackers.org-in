import { Redirect, Tabs } from 'expo-router';
import { Loading } from '@/components/ui';
import { tabIcon } from '@/components/TabIcon';
import { homeFor, useAuth } from '@/lib/auth';
import { C } from '@/lib/theme';

/** Customer (retail and bulk) area. Anyone else is sent to their own home. */
export default function CustomerLayout() {
  const { loading, session, me } = useAuth();
  if (loading) return <Loading />;
  if (!session || me?.role !== 'customer' || !me.full_name) return <Redirect href={session ? homeFor(me) : '/login'} />;
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: C.maroon }}>
      <Tabs.Screen name="shop" options={{ title: 'Shop', tabBarIcon: tabIcon('🎆') }} />
      <Tabs.Screen name="orders" options={{ title: 'My orders', tabBarIcon: tabIcon('📦') }} />
      <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: tabIcon('👤') }} />
    </Tabs>
  );
}
