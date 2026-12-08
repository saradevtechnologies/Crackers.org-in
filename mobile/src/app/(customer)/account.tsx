import { AccountScreen } from '@/components/Account';
import { useAuth } from '@/lib/auth';

export default function Account() {
  const { me } = useAuth();
  return <AccountScreen extra={me?.account_type === 'bulk' ? 'Bulk buyer account' : undefined} />;
}
