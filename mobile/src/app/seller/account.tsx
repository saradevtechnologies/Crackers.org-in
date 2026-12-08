import { AccountScreen } from '@/components/Account';
import { useSeller } from '@/lib/seller';

export default function SellerAccount() {
  const seller = useSeller();
  return <AccountScreen extra={`Shop ${seller.shop_id} · ${seller.company_name}`} />;
}
