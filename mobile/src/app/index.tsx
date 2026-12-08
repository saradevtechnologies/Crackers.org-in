import { Redirect } from 'expo-router';
import { Loading } from '@/components/ui';
import { homeFor, useAuth } from '@/lib/auth';

/** Start screen: sends each person to their home (shop, seller panel or login). */
export default function Index() {
  const { loading, session, me } = useAuth();
  if (loading) return <Loading />;
  return <Redirect href={session ? homeFor(me) : '/login'} />;
}
