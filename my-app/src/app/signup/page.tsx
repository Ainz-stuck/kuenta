import type { Metadata } from 'next';
import { AuthForm } from '@/src/components/auth/AuthForm';
import { AuthShell } from '@/src/components/auth/AuthShell';

export const metadata: Metadata = {
  title: 'Sign up — Kuenta',
  description:
    'Start tracking PHP wallets, transfers, and monthly category budgets with Kuenta.',
};

export default function SignupPage() {
  return (
    <AuthShell
      title="Sign up for Kuenta"
      subtitle="A default Cash wallet is set up automatically so you can log PHP transactions right away."
    >
      <AuthForm mode="signup" />
    </AuthShell>
  );
}
