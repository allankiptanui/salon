import Link from 'next/link';

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-5 py-16">
      <p className="label">Lilland Salon</p>
      <h1 className="text-4xl font-semibold leading-tight sm:text-5xl">Book your appointment in under a minute.</h1>
      <p className="mt-4 max-w-xl text-muted">Pick a service, choose your stylist, grab a time. No calls, no double-bookings.</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/signup" className="btn">Create account</Link>
        <Link href="/login" className="btn-ghost">Sign in</Link>
      </div>
    </main>
  );
}
