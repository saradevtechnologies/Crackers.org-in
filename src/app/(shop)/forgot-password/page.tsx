import { ForgotForm } from './ForgotForm';

export const metadata = { title: 'Forgot password' };

export default function ForgotPasswordPage({ searchParams }: { searchParams: { email?: string; first?: string } }) {
  const email = typeof searchParams.email === 'string' ? searchParams.email.slice(0, 200) : '';
  return <ForgotForm initialEmail={email} firstTime={searchParams.first === '1'} />;
}
