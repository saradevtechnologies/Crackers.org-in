import { Footer, Header, MobileTabs } from '@/components/Header';
import { BulkPausedBanner } from '@/components/BulkPausedBanner';
import { Toast } from '@/components/Toast';
import { Suspense } from 'react';
import { WhatsAppFloat } from '@/components/WhatsAppFloat';
import { getContact } from '@/lib/contact';

export const dynamic = 'force-dynamic';

export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  const contact = await getContact(); // cached; see lib/contact.ts
  return (
    <div className="flex min-h-screen flex-col pb-16 md:pb-0">
      <Header />
      <BulkPausedBanner />
      <Suspense fallback={null}>
        <Toast />
      </Suspense>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
      <Footer />
      <WhatsAppFloat number={contact.whatsapp} />
      <MobileTabs />
    </div>
  );
}
