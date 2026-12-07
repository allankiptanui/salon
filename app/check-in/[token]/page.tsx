import type { Metadata } from 'next';
import { createHash } from 'node:crypto';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { admin } from '@/lib/supabase/admin';
import { PublicCheckInForm } from '@/components/public-check-in-form';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Salon check-in', robots: { index: false, follow: false } };

export default async function PublicCheckInPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) notFound();
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const db = admin();
  const { data: qr } = await db.from('branch_checkin_qr')
    .select('salon_id,branch_id,active,revoked_at,salon_branches!branch_checkin_qr_branch_salon_fk(name,active)')
    .eq('token_hash', tokenHash).eq('active', true).is('revoked_at', null).maybeSingle();
  if (!qr || (qr.salon_branches as any)?.active !== true) notFound();
  const { data: services, error } = await db.from('salon_services')
    .select('id,name,duration_min,branch_id')
    .eq('salon_id', qr.salon_id).eq('active', true).is('deleted_at', null)
    .or(`branch_id.is.null,branch_id.eq.${qr.branch_id}`).order('name');
  if (error) {
    console.error('[public-checkin] service lookup failed:', error.message);
    return <main className="mx-auto max-w-lg px-4 py-12"><p role="alert" className="card text-sm text-danger">Check-in is temporarily unavailable. Please ask reception for help.</p></main>;
  }
  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-10">
      <header className="text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand">Welcome</p>
        <h1 className="mt-2 font-display text-3xl font-semibold">Your salon visit starts here</h1>
        <p className="mt-2 text-sm text-muted">Join the queue or continue to an appointment.</p>
      </header>
      <section className="card space-y-3">
        <div><h2 className="font-semibold">Want to book a specific time instead?</h2><p className="mt-1 text-sm text-muted">Choose a scheduled appointment if you already know when you want to visit. Sign in or create a customer account, then select the service, stylist and time. Your branch selection will be retained.</p></div>
        <div className="flex flex-wrap gap-2">
          <Link className="btn" href={`/login?next=${encodeURIComponent(`/app/customer/book?branch=${qr.branch_id}`)}`}>Book an appointment</Link>
          <Link className="btn-ghost" href={`/signup?next=${encodeURIComponent(`/app/customer/book?branch=${qr.branch_id}`)}`}>Create customer account</Link>
        </div>
        <p className="text-xs text-muted">Otherwise, use the walk-in check-in form below. You do not need an account to join the queue.</p>
      </section>
      <PublicCheckInForm token={token} branchName={(qr.salon_branches as any)?.name ?? 'Salon'} services={services ?? []} />
    </main>
  );
}
