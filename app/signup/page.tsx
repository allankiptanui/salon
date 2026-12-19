import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import { homeFor } from '@/lib/permissions';
import { safeNext } from '@/lib/salon/auth';

export const metadata: Metadata = { title: 'Join Lilland' };

const choices = [
  {
    eyebrow: 'For customers',
    title: 'I want to book a beauty service',
    description: 'Discover salons and independent professionals, compare services and prices, and manage your appointments in one place.',
    action: 'Create a customer account',
    href: '/signup/customer',
    note: 'You can book with participating salons and independent stylists.',
  },
  {
    eyebrow: 'Independent professional',
    title: 'I am a stylist with a studio',
    description: 'Create your own professional profile, publish your studio location, list your services and manage your own bookings.',
    action: 'Register as a studio stylist',
    href: '/signup/professional?delivery=studio',
    note: 'You manage your own professional business and marketplace listing.',
  },
  {
    eyebrow: 'Independent professional',
    title: 'I am a mobile stylist',
    description: 'Offer services at customers’ locations. Set your service areas and travel availability, while customer destination details remain private until a booking is accepted.',
    action: 'Register as a mobile stylist',
    href: '/signup/professional?delivery=mobile',
    note: 'You can add studio services later from the same provider account.',
  },
];

export default async function SignupChoicePage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const params = await searchParams;
  const next = params.next ? safeNext(params.next) : null;
  const session = await getSession();
  if (session) redirect(next ?? homeFor(session.role));
  const hrefFor = (href: string) => next ? `${href}${href.includes('?') ? '&' : '?'}next=${encodeURIComponent(next)}` : href;
  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <div className="mx-auto max-w-3xl text-center">
        <p className="eyebrow">Welcome to Lilland</p>
        <h1 className="mt-3 text-3xl font-semibold sm:text-4xl">First, tell us how you’ll use Lilland</h1>
        <p className="mt-3 text-sm leading-6 text-muted sm:text-base">
          Choose the option that best describes you. We’ll take you to the right account setup.
        </p>
      </div>

      <div className="mt-9 grid gap-4 md:grid-cols-3">
        {choices.map((choice) => (
          <section key={choice.title} className="card flex flex-col gap-4">
            <div>
              <p className="eyebrow">{choice.eyebrow}</p>
              <h2 className="mt-2 text-xl font-semibold">{choice.title}</h2>
              <p className="mt-3 text-sm leading-6 text-muted">{choice.description}</p>
            </div>
            <p className="mt-auto text-xs leading-5 text-muted">{choice.note}</p>
            <Link className="btn w-full" href={hrefFor(choice.href)}>{choice.action}</Link>
          </section>
        ))}
      </div>

      <section className="card mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-semibold">I work for a salon that already uses Lilland</p>
          <p className="mt-1 text-sm text-muted">Your salon owner or administrator creates your staff account and assigns your branch access. Sign in with the email they gave you.</p>
        </div>
        <Link className="btn-ghost shrink-0" href="/login">Sign in to my salon account</Link>
      </section>

      <p className="mt-7 text-center text-sm text-muted">
        Not sure which stylist option to choose? Independent professionals can offer studio services, mobile services, or both from one provider account.
      </p>
      <p className="mt-3 text-center text-sm text-muted">
        Already have an account? <Link className="text-brand underline underline-offset-4" href={next ? `/login?next=${encodeURIComponent(next)}` : '/login'}>Sign in</Link>
      </p>
    </main>
  );
}
