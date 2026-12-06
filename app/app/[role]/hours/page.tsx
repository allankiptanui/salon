import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { WEEKDAYS, hhmm } from '@/lib/salon/staff';
import { PageHeader } from '@/components/ui/page-header';

export const dynamic = 'force-dynamic';

// Read-only for stylists: a manager sets working hours (Module 4).
export default async function Hours() {
  const s = await requireRole(['staff']);
  const db = admin();
  const [{ data: hours, error: hoursError }, { data: svc, error: servicesError }] = await Promise.all([
    db.from('staff_hours').select('weekday,start_time,end_time').eq('salon_id', s.salonId).eq('branch_id', s.branchId).eq('staff_id', s.userId),
    db.from('staff_services').select('salon_services!staff_services_service_id_fkey(id,name,duration_min,branch_id)').eq('salon_id', s.salonId).eq('staff_id', s.userId)
  ]);
  const byDay = new Map((hours ?? []).map((h: any) => [h.weekday, h]));
  const order = [1, 2, 3, 4, 5, 6, 0];

  return (
    <>
      <PageHeader title="My hours" description="Customers can only book you inside these hours. Ask a manager to change them." />
      <ul className="card mt-6 divide-y divide-fg/10 !p-0">
        {order.map((d) => {
          const h: any = byDay.get(d);
          return (
            <li key={d} className="flex items-center justify-between px-5 py-3 text-sm">
              <span className="font-medium">{WEEKDAYS[d]}</span>
              <span className={h ? '' : 'text-muted'}>{h ? `${hhmm(h.start_time)} – ${hhmm(h.end_time)}` : 'Not working'}</span>
            </li>
          );
        })}
      </ul>
      <section className="mt-8">
        <h2 className="label">Services I offer</h2>
        <p className="mb-3 text-xs text-muted">These are the active services assigned to you for this branch, including their standard booking duration.</p>
        {servicesError ? <p role="alert" className="card text-sm text-danger">Your assigned services could not be loaded. Please refresh or contact your manager.</p> : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {(svc ?? []).filter((x: any) => x.salon_services && (!x.salon_services.branch_id || x.salon_services.branch_id === s.branchId)).map((x: any) => (
              <li key={x.salon_services.id} className="card flex items-center justify-between gap-3 !py-3">
                <span className="font-medium text-sm">{x.salon_services.name}</span>
                <span className="shrink-0 rounded-full bg-champagne px-2.5 py-1 text-xs text-muted">{x.salon_services.duration_min} min</span>
              </li>
            ))}
            {!svc?.some((x: any) => x.salon_services && (!x.salon_services.branch_id || x.salon_services.branch_id === s.branchId)) && <li className="card text-sm text-muted">No services are currently assigned to you at this branch. Ask your manager to review your service permissions.</li>}
          </ul>
        )}
      </section>
      {hoursError && <p role="alert" className="mt-4 text-sm text-danger">Your working hours could not be loaded.</p>}
    </>
  );
}
