import type { Metadata } from 'next';
import { AuthComplete } from '@/components/auth-complete';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Verify your account', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default function AuthCompletePage() {
  return <AuthComplete />;
}
