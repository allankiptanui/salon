import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { CancelButton } from '@/components/cancel-button';
import { CustomerDeposit } from '@/components/customer-deposit';
import { canCancel, fmtDateTime } from '@/lib/salon/dates';
import { getSettings } from '@/lib/settings';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/empty-state';
import { kes } from '@/lib/salon/format';
import { RefreshAppointments } from '@/components/refresh-appointments';
import { CustomerCashTipForm } from '@/components/customer-cash-tip-form';
import { ReviewForm } from '@/components/review-form';
import { CustomerReschedule } from '@/components/customer-reschedule';
import { PaymentHistory } from '@/components/payment-history';

export const dynamic = 'force-dynamic';
const PAGE = 10;
export default async function Appointments({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string; booked?: string }> }) {
  const s = await requireRole(['customer']);
  const sp = await searchParams;
  const tab = sp.tab === 'past' ? 'past' : 'upcoming';
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  const nowIso = new Date().toISOString();
  const { cancelHours, depositPercent } = await getSettings(s.salonId);

  let q = admin().from('appointments')
    .select('id,starts_at,ends_at,status,price,payment_status,staff_id,salon_services!appointments_service_id_fkey(name,duration_min),profiles!customer_id(phone),staff_profiles!appointments_staff_id_fkey(profiles!staff_profiles_user_id_fkey(full_name)),salon_branches!appointments_branch_fk(name)', { count: 'exact' })
    .eq('salon_id', s.salonId).eq('customer_id', s.userId);
  q = tab === 'upcoming'
    ? q.in('status', ['pending', 'confirmed']).gte('starts_at', nowIso).order('starts_at', { ascending: true })
    : q.or(`starts_at.lt.${nowIso},status.in.(completed,cancelled,no_show)`).order('starts_at', { ascending: false });
  const { data, count, error } = await q.range((page - 1) * PAGE, page * PAGE - 1);
  if (error) console.error('[customer-appointments] query failed:', error.message);
  const errorMessage = error ? (process.env.NODE_ENV === 'development' ? error.message : 'Your appointments could not be loaded. Please refresh and try again.') : '';
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));

  return (
    <>
      <PageHeader title="My appointments" description="Upcoming bookings and your history." actions={<div className="flex items-center gap-2"><RefreshAppointments /><Link href="/app/customer/book" className="btn">Book new</Link></div>} />
      {sp.booked && <p role="status" className="mb-4 rounded-xl bg-ok/10 px-3 py-2 text-sm text-ok">Booking created. Complete the configured deposit to secure your appointment.</p>}

      {errorMessage && <p role="alert" className="mt-4 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{errorMessage}</p>}
      <nav aria-label="Appointments" className="inline-flex rounded-full border border-line bg-card p-1 text-sm">
        {(['upcoming', 'past'] as const).map((t) => (
          <Link key={t} href={`/app/customer/appointments?tab=${t}`}
            aria-current={tab === t ? 'page' : undefined} className={`rounded-full px-4 py-1.5 capitalize ${tab === t ? 'bg-ink text-ink-fg' : 'text-muted hover:text-fg'}`}>{t}</Link>
        ))}
      </nav>

      {errorMessage ? null : !data?.length ? (
        <div className="mt-4"><EmptyState title={tab === 'upcoming' ? 'No upcoming appointments' : 'No past appointments yet'} action={tab === 'upcoming' ? <Link href="/app/customer/book" className="btn">Book now</Link> : undefined} /></div>
      ) : (
        <ul className="mt-4 space-y-3">
          {data.map((a: any) => (
            <li key={a.id} className="card">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-medium">{a.salon_services?.name}</p>
                  <p className="mt-1 text-xs text-muted">Booking reference: #{a.id.slice(0, 8).toUpperCase()}</p>
                  <p className="text-sm text-muted">{fmtDateTime(a.starts_at)} · {a.staff_profiles?.profiles?.full_name ?? 'Stylist'}</p><p className="text-xs text-muted">Expected finish: {fmtDateTime(a.ends_at)} · {a.salon_services?.duration_min??'—'} min</p>
                  <p className="text-xs text-muted">Branch: {a.salon_branches?.name ?? 'Branch details unavailable'}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm">{kes(a.price)}</span>
                  <StatusBadge status={a.status} />
                  {canCancel(a.status, a.starts_at, new Date(), cancelHours) && <CancelButton id={a.id} />}
                </div>
              </div>
              {tab === 'past' && a.status === 'completed' && <><CustomerCashTipForm appointmentId={a.id} /><ReviewForm appointmentId={a.id} /></>}
              {tab === 'upcoming' && (
                <CustomerDeposit
                  appointmentId={a.id}
                  price={a.price}
                  paymentStatus={a.payment_status}
                  depositPercent={depositPercent}
                  phone={a.profiles?.phone ?? ''}
                />
              )}
              {tab === 'upcoming' && a.status !== 'in_service' && <CustomerReschedule appointmentId={a.id} />}
              <PaymentHistory appointmentId={a.id} />
            </li>
          ))}
        </ul>
      )}

      <Pagination page={page} pages={pages} href={(p) => `/app/customer/appointments?tab=${tab}&page=${p}`} />
    </>
  );
}
