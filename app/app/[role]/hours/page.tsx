import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { WEEKDAYS, hhmm } from '@/lib/salon/staff';
import { PageHeader } from '@/components/ui/page-header';

export const dynamic = 'force-dynamic';

// Read-only for stylists: a manager sets working hours (Module 4).
export default async function Hours() {
  const s = await requireRole(['staff']);
  const db = admin();
  const [{ data: hours }, { data: svc }] = await Promise.all([
    db.from('staff_hours').select('weekday,start_time,end_time').eq('salon_id', s.salonId).eq('staff_id', s.userId)
      .or(`branch_id.is.null,branch_id.in.(${s.branchIds.join(',')})`),
    db.from('staff_services').select('salon_services(name)').eq('salon_id', s.salonId).eq('staff_id', s.userId)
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
      <h2 className="label mt-8">Services I offer</h2>
      <div className="flex flex-wrap gap-2">
        {(svc ?? []).map((x: any, i: number) => <span key={i} className="rounded-full border border-fg/20 px-3 py-1 text-sm">{x.salon_services?.name}</span>)}
        {!svc?.length && <p className="text-sm text-muted">No services assigned yet.</p>}
      </div>
    </>
  );
}
