import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Mail, Phone } from 'lucide-react';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { fmtDateTime } from '@/lib/salon/dates';
import { initials, kes } from '@/lib/salon/format';
import { customerStats } from '@/lib/salon/crm';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { StatusBadge } from '@/components/ui/status-badge';
import { EmptyState } from '@/components/ui/empty-state';

export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function CustomerDetail({ params }: { params: Promise<{ role: string; id: string }> }) {
  const s = await requireRole(['receptionist', 'manager', 'admin']);
  const { role, id } = await params;
  if (role !== s.role) notFound();
  const isReceptionist = s.role === 'receptionist';
  const branchScoped = s.role === 'manager' || isReceptionist;
  if (!UUID.test(id)) notFound();
  const db = admin();
  const { data: membership, error: membershipError } = await db.from('salon_customers')
    .select('customer_id').eq('salon_id', s.salonId).eq('customer_id', id).eq('active', true).maybeSingle();
  if (membershipError || !membership) notFound();
  if (branchScoped) {
    const { data: visibleAppointment, error: visibilityError } = await db.from('appointments')
      .select('id').eq('salon_id',s.salonId).eq('customer_id',id).in('branch_id',s.branchIds).limit(1).maybeSingle();
    if (visibilityError || !visibleAppointment) notFound();
  }
  const appointmentsQuery: any = isReceptionist
    ? db.from('appointments').select('id,starts_at,status,salon_services!appointments_service_id_fkey(name),staff_profiles!appointments_staff_id_fkey(profiles(full_name))')
        .eq('salon_id', s.salonId).eq('customer_id', id)
    : db.from('appointments').select('id,starts_at,status,price,notes,salon_services!appointments_service_id_fkey(name),staff_profiles!appointments_staff_id_fkey(profiles(full_name))')
        .eq('salon_id', s.salonId).eq('customer_id', id);
  const scopedAppointmentsQuery = branchScoped ? appointmentsQuery.in('branch_id', s.branchIds) : appointmentsQuery;
  const [profileResult, appointmentResult] = await Promise.all([
    isReceptionist
      ? db.from('profiles').select('id,full_name,phone,created_at').eq('id', id).eq('role', 'customer').is('deleted_at', null).maybeSingle()
      : db.from('profiles').select('id,full_name,email,phone,created_at,suspended_at').eq('id', id).eq('role', 'customer').is('deleted_at', null).maybeSingle(),
    scopedAppointmentsQuery.order('starts_at', { ascending: false }).limit(200)
  ]);
  const c = profileResult.data as any;
  const appts = appointmentResult.data;
  if (!c) notFound();
  const list = (appts ?? []) as any[];
  const st = customerStats(list.map((a) => ({ status: a.status, price: a.price ?? 0, starts_at: a.starts_at })));

  return (
    <>
      <PageHeader title={c.full_name ?? 'Customer'} description={`Customer since ${new Date(c.created_at).toLocaleDateString('en-KE', { month: 'long', year: 'numeric' })}`}
        actions={<Link href={`/app/${role}/customers`} className="btn-ghost">All customers</Link>} />
      <div className="card mb-6 flex flex-wrap items-center gap-5">
        <span aria-hidden className="flex h-16 w-16 items-center justify-center rounded-full bg-champagne font-display text-2xl text-brand">{initials(c.full_name ?? c.email ?? '?')}</span>
        <div className="space-y-1 text-sm">
          {!isReceptionist && <p className="flex items-center gap-2"><Mail size={15} aria-hidden className="text-brand" /> <a className="hover:text-brand" href={`mailto:${c.email}`}>{c.email}</a></p>}
          <p className="flex items-center gap-2"><Phone size={15} aria-hidden className="text-brand" /> {c.phone ? <a className="hover:text-brand" href={`tel:+${c.phone}`}>+{c.phone}</a> : <span className="text-muted">No phone saved</span>}</p>
          {!isReceptionist && c.suspended_at && <p><StatusBadge status="suspended" /></p>}
        </div>
      </div>
      <div className={`grid grid-cols-2 gap-3 ${isReceptionist ? 'lg:grid-cols-3' : 'lg:grid-cols-4'}`}>
        <StatCard label="Completed visits" value={st.visits} hint={st.first ? `since ${new Date(st.first).toLocaleDateString('en-KE', { month: 'short', year: 'numeric' })}` : undefined} />
        {!isReceptionist && <StatCard label="Total spent" value={kes(st.spend)} hint={st.visits ? `${kes(st.avg)} per visit` : undefined} />}
        <StatCard label="Cancelled" value={st.cancelled} />
        <StatCard label="No-shows" value={st.noShows} />
      </div>
      <h2 className="label mt-10">Appointment history</h2>
      {!list.length ? <EmptyState title="No appointments yet" /> : (
        <div className="card overflow-x-auto !p-0">
          <table className="table-clean">
            <thead><tr><th>When</th><th>Service</th><th>Stylist</th><th>Status</th>{!isReceptionist && <th>Price</th>}</tr></thead>
            <tbody>
              {list.map((a) => (
                <tr key={a.id}><td>{fmtDateTime(a.starts_at)}</td><td>{a.salon_services?.name}{!isReceptionist && a.notes && <span className="block text-xs text-muted">Note: {a.notes}</span>}</td>
                  <td>{a.staff_profiles?.profiles?.full_name ?? 'Stylist'}</td><td><StatusBadge status={a.status} /></td>{!isReceptionist && <td>{kes(a.price)}</td>}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
