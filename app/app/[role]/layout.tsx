import { notFound } from 'next/navigation';
import { requireRole } from '@/lib/session';
import { isRole, type Role } from '@/lib/permissions';
import { admin } from '@/lib/supabase/admin';
import { NAV } from '@/lib/nav';
import { Shell } from '@/components/shell/shell';
import { ScheduledShiftAutoClockout } from '@/components/scheduled-shift-auto-clockout';
import { getRoleRequestCount } from '@/lib/salon/request-inbox-count';

export const dynamic = 'force-dynamic';

export default async function AreaLayout({ children, params }: { children: React.ReactNode; params: Promise<{ role: string }> }) {
  const { role } = await params;
  if (!isRole(role)) notFound();
  const allowed: Role[] = role === 'admin' ? ['admin'] : role === 'manager' ? ['manager', 'admin'] : [role];
  const s = await requireRole(allowed);

  const db = admin();
  const [{ count }, requestCount] = await Promise.all([
    db.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', s.userId).eq('salon_id', s.salonId).is('read_at', null),
    getRoleRequestCount(db, s)
  ]);
  const navItems = NAV[role].map(item => item.path === '/requests' ? { ...item, badgeCount: requestCount } : item);

  let scheduledShift: { id: string; branchId: string; scheduledEndAt: string; breakStartedAt: string | null } | null = null;
  if (role === 'staff') {
    const { data: openShift, error: openShiftError } = await db.from('staff_time_entries')
      .select('id,branch_id,clock_in_at,break_started_at')
      .eq('salon_id', s.salonId).eq('staff_id', s.userId).is('clock_out_at', null).maybeSingle();
    if (openShiftError) console.error('[staff-layout] open shift lookup failed:', openShiftError.message);
    if (openShift) {
      const weekdayLabel = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Nairobi', weekday: 'short' }).format(new Date(openShift.clock_in_at));
      const weekday = ({ Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 } as Record<string, number>)[weekdayLabel];
      const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(openShift.clock_in_at));
      const { data: hours, error: hoursError } = await db.from('staff_hours').select('end_time')
        .eq('salon_id', s.salonId).eq('staff_id', s.userId).eq('branch_id', openShift.branch_id).eq('weekday', weekday).maybeSingle();
      if (hoursError) console.error('[staff-layout] scheduled hours lookup failed:', hoursError.message);
      if (hours?.end_time) {
        scheduledShift = {
          id: openShift.id,
          branchId: openShift.branch_id,
          scheduledEndAt: new Date(`${localDate}T${hours.end_time}+03:00`).toISOString(),
          breakStartedAt: openShift.break_started_at
        };
      }
    }
  }

  return <>
    {scheduledShift && <ScheduledShiftAutoClockout shiftId={scheduledShift.id} branchId={scheduledShift.branchId}
      scheduledEndAt={scheduledShift.scheduledEndAt} breakStartedAt={scheduledShift.breakStartedAt} />}
    <Shell role={role} userId={s.userId} items={navItems} unread={count ?? 0} name={s.fullName ?? ''} email={s.email ?? ''}>{children}</Shell>
  </>;
}
