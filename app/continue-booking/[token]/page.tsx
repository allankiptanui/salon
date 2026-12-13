import type { Metadata } from 'next';
import Link from 'next/link';
import { createHash } from 'node:crypto';
import { admin } from '@/lib/supabase/admin';
import { AcceptWalkinInvite } from '@/components/accept-walkin-invite';
import { kes } from '@/lib/salon/format';
import { getSession } from '@/lib/session';
import { SignOut } from '@/components/sign-out';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Continue your salon booking', robots: { index: false, follow: false } };

export default async function ContinueBookingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) return <main className="mx-auto max-w-lg px-4 py-12"><p className="card text-sm">This booking invitation is invalid.</p></main>;
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const db = admin();
  const { data: invite } = await db.from('walk_in_booking_invites')
    .select('id,salon_id,queue_entry_id,slot_hold_id,expires_at,consumed_at')
    .eq('token_hash', tokenHash).maybeSingle();
  if (!invite) return <main className="mx-auto max-w-lg px-4 py-12"><p className="card text-sm">This booking invitation is invalid. Please ask reception for a new offer.</p></main>;
  const [{ data: entry }, { data: hold }] = await Promise.all([
    db.from('walk_in_queue_entries').select('customer_name,recipient_name,recipient_age,age_category_label_snapshot,price_snapshot,currency,service_id,branch_id,status').eq('id', invite.queue_entry_id).maybeSingle(),
    db.from('appointment_slot_holds').select('staff_id,starts_at,ends_at,status,expires_at').eq('id', invite.slot_hold_id).maybeSingle()
  ]);
  if (!entry || !hold) return <main className="mx-auto max-w-lg px-4 py-12"><p className="card text-sm">This booking offer is no longer available.</p></main>;
  const [{ data: service }, { data: branch }, { data: staff }] = await Promise.all([
    db.from('salon_services').select('name').eq('id', entry.service_id).maybeSingle(),
    db.from('salon_branches').select('name').eq('id', entry.branch_id).maybeSingle(),
    db.from('profiles').select('full_name').eq('id', hold.staff_id).maybeSingle()
  ]);
  const session = await getSession();
  const signedInCustomer = session?.role === 'customer';
  const wrongAccount = Boolean(session && session.role !== 'customer');
  const next = `/continue-booking/${token}`;
  const expired = new Date(invite.expires_at).getTime() <= Date.now() || hold.status !== 'held' || new Date(hold.expires_at).getTime() <= Date.now();
  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-12">
      <header className="text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand">Appointment invitation</p>
        <h1 className="mt-2 font-display text-3xl font-semibold">Your appointment is ready</h1>
        <p className="mt-2 text-sm text-muted">Review the details and continue securely.</p>
      </header>
      <section className="card space-y-3">
        <div><p className="text-xs text-muted">Person receiving the service</p><p className="font-medium">{entry.recipient_name}</p><p className="mt-1 text-xs text-muted">Booking contact: {entry.customer_name}</p></div>
        <div><p className="text-xs text-muted">Service</p><p className="font-medium">{service?.name ?? 'Salon service'}</p></div>
        <div><p className="text-xs text-muted">Branch</p><p className="font-medium">{branch?.name ?? 'Salon branch'}</p></div>
        <div><p className="text-xs text-muted">Stylist</p><p className="font-medium">{staff?.full_name ?? 'Assigned stylist'}</p></div>
        <div><p className="text-xs text-muted">Appointment time</p><p className="font-medium">{new Date(hold.starts_at).toLocaleString('en-KE',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Nairobi'})}</p></div>
        <div><p className="text-xs text-muted">Price</p><p className="text-xl font-semibold">{kes(entry.price_snapshot)}</p><p className="text-xs text-muted">{entry.recipient_age} years · {entry.age_category_label_snapshot} price locked for this offer</p></div>
        <p className="text-xs text-muted">This invitation expires {new Date(invite.expires_at).toLocaleTimeString('en-KE',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Nairobi'})}. The appointment is not confirmed until the required deposit is successfully paid.</p>
      </section>
      {expired ? <p role="alert" className="card text-sm text-danger">This offer has expired. Please ask reception to offer another appointment time.</p>
        : signedInCustomer ? <AcceptWalkinInvite token={token}/>
        : wrongAccount ? <section className="card space-y-3"><p className="text-sm">You are signed in with a salon staff account. Sign out, then sign in or create a customer account to continue this invitation.</p><SignOut redirectTo={next} /></section>
        : <section className="card space-y-3">
          <p className="text-sm">Sign in or create your customer account to accept this offer. Your check-in details and selected service will be carried forward.</p>
          <Link className="btn w-full" href={`/signup?next=${encodeURIComponent(next)}`}>Create customer account</Link>
          <Link className="btn-ghost w-full" href={`/login?next=${encodeURIComponent(next)}`}>I already have an account</Link>
        </section>}
    </main>
  );
}
