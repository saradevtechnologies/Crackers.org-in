import { PageHeader } from '@/components/admin/kit';
import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';

import { AddSellerForm } from './AddSellerForm';

export const metadata = { title: 'Add a seller' };

export default async function NewSeller() {
  await requireAdmin();
  return (
    <div className="max-w-2xl">
      <PageHeader icon="store"
        title="Add a seller"
        sub="For shops you've already checked. They're approved straight away and can log in with their mobile number."
        actions={
          <Link href="/admin/sellers" className="btn-ghost">
            Back to sellers
          </Link>
        }
      />
      <AddSellerForm />
    </div>
  );
}
