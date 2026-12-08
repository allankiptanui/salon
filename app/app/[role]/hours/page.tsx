import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { WEEKDAYS, hhmm } from '@/lib/salon/staff';
import { PageHeader } from '@/components/ui/page-header';
import { StaffClockControls } from '@/components/staff-clock-controls';

export const dynamic = 'force-dynamic';

// Read-only for stylists: a manager sets working hours (Module 4).
export default async function Hours() {
  const s = await requireRole(['staff']);
  const db = admin();
  const [{ data: hours, error: hoursError }, { data: svc, error: servicesError }, { data: openShift }, { data: serviceChanges }] = await Promise.all([
    db.from('staff_hours').select('weekday,start_time,end_time').eq('salon_id', s.salonId).eq('branch_id', s.branchId).eq('staff_id', s.userId),
    db.from('staff_services').select('salon_services!staff_services_service_id_fkey(id,name,duration_min,branch_id)').eq('salon_id', s.salonId).eq('staff_id', s.userId),
    db.from('staff_time_entries').select('id,clock_in_at,break_started_at,break_minutes').eq('salon_id',s.salonId).eq('staff_id',s.userId).is('clock_out_at',null).maybeSingle(),
    db.from('staff_service_changes').select('id,change_type,reason,created_at,salon_services(name),profiles!staff_service_changes_changed_by_fkey(full_name)').eq('salon_id',s.salonId).eq('staff_id',s.userId).order('created_at',{ascending:false}).limit(10)
  ]);
  const byDay = new Map((hours ?? []).map((h: any) => [h.weekday, h]));
  const order = [1, 2, 3, 4, 5, 6, 0];

  return (
    <>
      <PageHeader title="My hours" description="Your branch schedule, qualified services and recorded working time." />
      <StaffClockControls openShiftId={openShift?.id ?? null} clockInAt={openShift?.clock_in_at ?? null} breakStartedAt={openShift?.break_started_at ?? null} breakMinutes={openShift?.break_minutes ?? 0} branchId={s.branchId} />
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
      <section className="mt-8"><h2 className="label">Service assignment history</h2>{!serviceChanges?.length ? <p className="text-sm text-muted">No service changes recorded.</p> : <ul className="space-y-2">{serviceChanges.map((x:any)=><li key={x.id} className="card !py-3"><p className="text-sm font-medium">{x.salon_services?.name ?? 'Service'} · {x.change_type==='assigned'?'Assigned':'Revoked'}</p><p className="text-xs text-muted">{x.reason} · {x.profiles?.full_name ?? 'Management'} · {new Date(x.created_at).toLocaleString('en-KE')}</p></li>)}</ul>}</section>
      {hoursError && <p role="alert" className="mt-4 text-sm text-danger">Your working hours could not be loaded.</p>}
    </>
  );
}
