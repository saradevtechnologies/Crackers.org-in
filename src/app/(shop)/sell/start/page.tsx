import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { getT } from '@/lib/i18n';
import { PageTitle } from '@/components/ui';
import { ShopForm } from './ShopForm';

export const metadata = { title: 'Register your shop' };

/** Public seller registration (link and QR from Admin → Sellers → Sign-up link & QR). */
export default async function SellStart({ searchParams }: { searchParams: { email?: string } }) {
  const { user } = await getSession();
  if (user) redirect('/sell');
  const t = getT();
  const email = typeof searchParams.email === 'string' ? searchParams.email.slice(0, 200) : '';
  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle title={t('rs.title')} sub={t('rs.sub')} />
      <ShopForm loginEmail={null} initialEmail={email} />
    </div>
  );
}
