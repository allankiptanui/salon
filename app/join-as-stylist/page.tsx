import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Join Lilland as a stylist' };

const independentSignup = '/signup?next=%2Fprovider%2Fsetup';

export default function JoinAsStylistPage() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
      <div className="mx-auto max-w-3xl text-center">
        <p className="eyebrow">For beauty professionals</p>
        <h1 className="mt-3 text-3xl font-semibold sm:text-4xl">How do you work?</h1>
        <p className="mt-3 text-sm leading-6 text-muted sm:text-base">
          Choose the arrangement that matches your work. You can offer more than one service location where the option allows it.
        </p>
      </div>

      <div className="mt-9 grid gap-4 md:grid-cols-2">
        <section className="card flex flex-col gap-4">
          <div>
            <p className="eyebrow">Independent professional</p>
            <h2 className="mt-2 text-xl font-semibold">Mobile stylist</h2>
            <p className="mt-2 text-sm leading-6 text-muted">
              You travel to the customer. You set your mobile service areas, travel arrangements and the services you provide at a customer's location.
            </p>
          </div>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
            <li>You manage your own professional profile and bookings.</li>
            <li>Your exact mobile base address stays private.</li>
            <li>Customers provide their destination during booking.</li>
          </ul>
          <Link className="btn mt-auto w-full" href={independentSignup}>Register as a mobile stylist</Link>
        </section>

        <section className="card flex flex-col gap-4">
          <div>
            <p className="eyebrow">Independent professional</p>
            <h2 className="mt-2 text-xl font-semibold">Studio stylist</h2>
            <p className="mt-2 text-sm leading-6 text-muted">
              Customers visit your studio or an approved meeting point. You publish the location customers should use and set your studio availability.
            </p>
          </div>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
            <li>You manage your own professional profile and bookings.</li>
            <li>You control which studio location is public.</li>
            <li>You set your own services, prices and availability.</li>
          </ul>
          <Link className="btn mt-auto w-full" href={independentSignup}>Register as a studio stylist</Link>
        </section>

        <section className="card flex flex-col gap-4 md:col-span-2">
          <div>
            <p className="eyebrow">Salon team member</p>
            <h2 className="mt-2 text-xl font-semibold">Salon-employed stylist</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
              You work for a salon that uses Lilland. Your salon owner or administrator creates or selects your staff account, assigns the staff role and branch access, and activates your team membership. You do not create an independent provider account.
            </p>
          </div>
          <div className="rounded-xl border border-line bg-bg/60 p-4 text-sm">
            <p className="font-medium">Already invited by your salon?</p>
            <p className="mt-1 text-muted">Sign in with the email address your salon assigned to you. Your staff workspace will appear after the salon activates your access.</p>
          </div>
          <Link className="btn-ghost mt-auto w-full sm:w-fit" href="/login">Sign in to your salon account</Link>
        </section>
      </div>

      <p className="mt-8 text-center text-sm text-muted">
        Independent stylists can offer studio services, mobile services, or both from the same professional account. Choose the delivery method for each service during setup.
      </p>
    </main>
  );
}
