import type { Metadata } from 'next';
import Link from 'next/link';
import { CalendarCheck, MapPin, Scissors, ShieldCheck } from 'lucide-react';
import { AuthForm } from '@/components/auth-form';
import { AuthLayout } from '@/components/auth/auth-layout';
import { ProfessionalSignupForm } from '@/components/professional-signup-form';
import { getSession } from '@/lib/session';

export const metadata: Metadata = { title: 'For marketplace professionals' };

const pill = (on: boolean) => `flex min-h-11 flex-1 items-center justify-center rounded-full px-4 text-sm font-medium transition ${on ? 'bg-ink text-ink-fg' : 'text-muted hover:text-fg'}`;

export default async function ProfessionalsPage({ searchParams }: { searchParams: Promise<{ mode?: string; delivery?: string }> }) {
  const params = await searchParams;
  const signup = params.mode === 'signup';
  const delivery = params.delivery === 'studio' ? 'studio' : 'mobile';
  const session = await getSession();

  return (
    <AuthLayout title={signup ? 'Join the marketplace.' : 'Welcome back, pro.'} subtitle="For independent mobile and studio stylists." aside={{ headline: 'Your craft, your own calendar.', items: [
      [Scissors, 'Your services, your prices', 'Publish what you offer and what it costs.'],
      [CalendarCheck, 'You set availability', 'Choose when and how customers can book you.'],
      [MapPin, 'Studio, mobile or both', 'Offer either from one professional account.'],
      [ShieldCheck, 'Private base address', 'Your exact mobile base address stays private.']
    ] }}>
      {session ? (
        <div className="card space-y-4">
          <p className="text-sm text-muted">You are already signed in.</p>
          <Link href="/provider" className="btn w-full">Open my professional workspace</Link>
          <Link href="/app" className="btn-ghost w-full">Go to my account</Link>
        </div>
      ) : (
        <>
          <nav aria-label="Sign in or sign up" className="mb-6 flex gap-1 rounded-full border border-line bg-card p-1">
            <Link href="/professionals" aria-current={!signup ? 'page' : undefined} className={pill(!signup)}>Sign in</Link>
            <Link href="/professionals?mode=signup" aria-current={signup ? 'page' : undefined} className={pill(signup)}>Sign up</Link>
          </nav>
          {signup ? (
            <>
              <nav aria-label="How you work" className="mb-6 flex gap-1 rounded-full bg-champagne p-1">
                {(['mobile', 'studio'] as const).map((d) => (
                  <Link key={d} href={`/professionals?mode=signup&delivery=${d}`} aria-current={delivery === d ? 'true' : undefined} className={pill(delivery === d)}>{d === 'mobile' ? 'I travel to clients' : 'Clients visit me'}</Link>
                ))}
              </nav>
              <ProfessionalSignupForm key={delivery} delivery={delivery} next={`/provider/setup?delivery=${delivery}`} />
            </>
          ) : (
            <AuthForm mode="login" fallbackNext="/provider" signupHref="/professionals?mode=signup" />
          )}
          <p className="mt-6 text-center text-sm text-muted">Employed by a salon? <Link href="/login" className="link">Use the salon sign in</Link></p>
        </>
      )}
    </AuthLayout>
  );
}
